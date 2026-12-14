<?php

namespace App\Modules\Reconciliation\Services;

use App\Models\User;
use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Ledger\Services\FinancePostingService;
use App\Modules\Payouts\Contracts\PayoutAdapter;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class ReconciliationService
{
    public static function canonical(array $value): string
    {
        $sort = function (array $v) use (&$sort): array {
            if (! array_is_list($v)) {
                ksort($v, SORT_STRING);
            }foreach ($v as &$item) {
                if (is_array($item)) {
                    $item = $sort($item);
                }
            }unset($item);

            return $v;
        };

        return json_encode($sort($value), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    public function run(array $input, int $actor, ?string $signature): object
    {
        app(FinancePolicyService::class)->sandbox();
        $records = $input['records'] ?? app(PayoutAdapter::class)->listReconciliationEvents($input['currency'], $input['period_start'], $input['period_end']);
        $canonical = ['source_statement_ref' => $input['source_statement_ref'], 'currency' => $input['currency'], 'period_start' => $input['period_start'], 'period_end' => $input['period_end'], 'records' => $records];
        $raw = self::canonical($canonical);
        $checksum = hash('sha256', $raw);
        if (isset($input['records'])) {
            $secret = config('finance.mock_secret');
            abort_unless(is_string($secret) && strlen($secret) >= 24 && $signature && hash_equals(hash_hmac('sha256', 'statement.'.$raw, $secret), $signature), 403, 'Statement authenticity check failed. Only signed sandbox imports are supported.');
        }

        return DB::transaction(function () use ($input, $actor, $records, $checksum) {
            app(FinancePolicyService::class)->lock();
            $old = DB::table('reconciliation_runs')->where('source_statement_ref', $input['source_statement_ref'])->first();
            if ($old) {
                abort_unless($old->source_checksum === $checksum && $old->currency === $input['currency'], 409, 'Statement reference conflicts.');

                return $old;
            }$id = DB::table('reconciliation_runs')->insertGetId(['provider' => isset($input['records']) ? 'signed_sandbox_import' : 'mock_payout', 'currency' => $input['currency'], 'period_start' => $input['period_start'], 'period_end' => $input['period_end'], 'source_statement_ref' => $input['source_statement_ref'], 'source_checksum' => $checksum, 'created_by' => $actor, 'created_at' => now(), 'updated_at' => now()]);
            $counts = [];
            foreach ($records as $r) {
                $key = $r['kind'].':'.$r['external_reference'];
                $counts[$key] = ($counts[$key] ?? 0) + 1;
            }$seen = [];
            $matched = 0;
            $variance = 0;
            foreach ($records as $r) {
                $key = $r['kind'].':'.$r['external_reference'];
                if (isset($seen[$key])) {
                    continue;
                }$seen[$key] = true;
                $actual = Money::minor($r['amount']);
                $expected = 0;
                $status = 'missing_internal';
                $reason = 'No stable internal reference matches this provider record.';
                $internal = null;
                if ($counts[$key] > 1) {
                    $status = 'duplicate_source';
                    $reason = 'Duplicate provider reference in the same statement; no amount-only matching or posting performed.';
                } elseif ($r['currency'] !== $input['currency']) {
                    $status = 'currency_variance';
                    $reason = 'Provider row currency differs from this currency-isolated run.';
                } else {
                    [$expected,$internal,$status,$reason] = $this->match($r, $checksum);
                }
                $delta = $actual - $expected;
                if ($status === 'matched') {
                    $matched++;
                }$variance += abs($delta);
                DB::table('reconciliation_items')->insert(['run_id' => $id, 'internal_event_ref' => $internal, 'provider_event_ref' => $key, 'kind' => $r['kind'], 'expected_amount' => Money::decimal($expected), 'actual_amount' => $r['amount'], 'variance' => Money::decimal($delta), 'match_status' => $status, 'reason' => $reason]);
            }
            foreach ($this->expected($input['currency'], $input['period_start'], $input['period_end']) as $r) {
                $key = $r['kind'].':'.$r['reference'];
                if (isset($seen[$key])) {
                    continue;
                }$variance += $r['amount'];
                DB::table('reconciliation_items')->insert(['run_id' => $id, 'internal_event_ref' => $r['reference'], 'provider_event_ref' => 'missing:'.$key, 'kind' => $r['kind'], 'expected_amount' => Money::decimal($r['amount']), 'actual_amount' => '0.00', 'variance' => Money::decimal(-$r['amount']), 'match_status' => 'missing_provider', 'reason' => 'Internal reference absent from the supplied period statement; check timing and completeness.']);
            }
            DB::table('reconciliation_runs')->where('id', $id)->update(['matched_count' => $matched, 'variance_total' => Money::decimal($variance), 'updated_at' => now()]);
            Audit::record('finance.reconciliation_imported', 'reconciliation_run:'.$id, ['source_checksum' => $checksum, 'mode' => 'sandbox']);

            return DB::table('reconciliation_runs')->find($id);
        });
    }

    private function match(array $r, string $checksum): array
    {
        $ref = $r['external_reference'];
        $kind = $r['kind'];
        $expected = null;
        $internal = null;
        $status = 'matched';
        $reason = 'Matched on exact provider ID, currency and amount.';
        if ($kind === 'capture') {
            $p = DB::table('payments')->where('payment_external_id', $ref)->where('currency', $r['currency'])->first();
            if ($p) {
                $expected = Money::minor((string) $p->amount);
                $internal = $ref;
                if (! $p->captured_at || ! DB::table('financial_events as e')->join('finance_event_postings as f', 'f.financial_event_id', '=', 'e.id')->where('e.payment_id', $p->id)->where('e.event_type', 'payment.captured')->where('f.status', 'posted')->exists()) {
                    $status = 'timing_difference';
                    $reason = 'Provider record exists before a verified internal capture.';
                }
            }
        } elseif ($kind === 'refund') {
            $p = DB::table('refunds')->where('provider_reference', $ref)->where('currency', $r['currency'])->first();
            if ($p) {
                $expected = Money::minor((string) $p->amount);
                $internal = $ref;
                if ($p->status !== 'succeeded' || ! DB::table('financial_events as e')->join('finance_event_postings as f', 'f.financial_event_id', '=', 'e.id')->where('e.external_reference', 'refund:stripe:'.$ref)->where('f.status', 'posted')->exists()) {
                    $status = 'timing_difference';
                    $reason = 'Refund provider status is not yet confirmed internally.';
                }
            }
        } elseif (in_array($kind, ['payout', 'transfer', 'return'], true)) {
            $p = DB::table('payouts')->where($kind === 'transfer' ? 'provider_transfer_id' : 'provider_payout_id', $ref)->where('currency', $r['currency'])->first();
            if ($p) {
                $expected = Money::minor((string) $p->amount);
                $internal = $ref;
                if (($kind === 'payout' && $p->status !== 'settled') || ($kind === 'return' && $p->status !== 'returned') || ($kind === 'transfer' && $p->transfer_state !== 'paid')) {
                    $status = 'timing_difference';
                    $reason = 'Provider movement awaits verified matching internal status.';
                }
            }
        } elseif ($kind === 'dispute') {
            $d = DB::table('disputes')->where('provider_dispute_id', $ref)->where('currency', $r['currency'])->first();
            if ($d) {
                $expected = Money::minor((string) $d->amount);
                $internal = $ref;
                if ($d->final_outcome !== 'lost') {
                    $status = 'timing_difference';
                    $reason = 'Dispute is not a recognized final loss; review provider cash timing.';
                }
            }
        } elseif ($kind === 'payment_fee') {
            $p = DB::table('payments')->where('payment_external_id', $ref)->where('currency', $r['currency'])->whereNotNull('captured_at')->first();
            if ($p) {
                $items = DB::table('order_items')->where('order_id', $p->order_id)->orderBy('id')->get();
                $facts = DB::table('finance_cost_facts')->whereIn('external_reference', $items->map(fn ($i) => 'fee:'.$ref.':'.$i->id))->get();
                if ($facts->isNotEmpty()) {
                    $expected = $facts->sum(fn ($f) => Money::minor((string) $f->amount));
                    $reason = 'Compared with immutable authenticated fee facts; changes require approved compensation.';
                } else {
                    $alloc = Money::allocate(Money::minor($r['amount']), $items->mapWithKeys(fn ($i) => [$i->id => Money::minor((string) $i->item_total)])->all());
                    foreach ($items as $i) {
                        app(FinancePostingService::class)->cost($i->id, 'payment_fee', $alloc[$i->id], 'fee:'.$ref.':'.$i->id, hash('sha256', json_encode($r)));
                    }$expected = Money::minor($r['amount']);
                    $reason = 'Authenticated actual fee posted according to the immutable purchase payer policy.';
                }$internal = $ref;
            }
        } elseif (in_array($kind, ['pod_print', 'pod_shipping'], true)) {
            $pod = DB::table('pod_orders')->where('order_item_id', $r['order_item_id'] ?? 0)->first();
            if ($pod && $pod->external_id && str_starts_with($ref, $pod->external_id.':invoice:')) {
                $i = DB::table('order_items')->find($pod->order_item_id);
                $o = DB::table('orders')->find($i->order_id);
                abort_unless($o->currency === $r['currency'], 422, 'Invoice currency mismatch.');
                $q = DB::table('pod_quotes')->find($pod->pod_quote_id);
                $expected = $q ? Money::minor((string) ($kind === 'pod_print' ? $q->print_cost : $q->shipping_cost)) : 0;
                $internal = $pod->external_id;
                app(FinancePostingService::class)->cost($i->id, $kind, Money::minor($r['amount']), $kind.':'.$ref, hash('sha256', json_encode($r)));
                $reason = 'Authenticated actual invoice posted; estimate remains immutable.';
            }
        }
        if ($expected === null) {
            return [0, null, 'missing_internal', 'No exact stable provider reference was found.'];
        }if ($expected !== Money::minor($r['amount'])) {
            $status = $kind === 'payment_fee' ? 'fee_mismatch' : ($kind === 'pod_print' || $kind === 'pod_shipping' ? 'pod_cost_variance' : 'amount_variance');
            $reason = 'Provider amount differs; no original financial snapshot was overwritten.';
        }

        return [$expected, $internal, $status, $reason];
    }

    private function expected(string $currency, string $from, string $to): array
    {
        $out = [];
        foreach (DB::table('payments')->where('provider', 'stripe')->where('currency', $currency)->whereBetween('captured_at', [$from.' 00:00:00', $to.' 23:59:59'])->get() as $p) {
            $out[] = ['kind' => 'capture', 'reference' => $p->payment_external_id, 'amount' => Money::minor((string) $p->amount)];
        }foreach (DB::table('refunds')->where('status', 'succeeded')->where('currency', $currency)->whereBetween('completed_at', [$from.' 00:00:00', $to.' 23:59:59'])->get() as $r) {
            $out[] = ['kind' => 'refund', 'reference' => $r->provider_reference, 'amount' => Money::minor((string) $r->amount)];
        }foreach (DB::table('payouts')->where('provider', 'mock_payout')->where('status', 'settled')->where('currency', $currency)->whereBetween('settled_at', [$from.' 00:00:00', $to.' 23:59:59'])->get() as $p) {
            $out[] = ['kind' => 'payout', 'reference' => $p->provider_payout_id, 'amount' => Money::minor((string) $p->amount)];
        }

        return $out;
    }

    public function statement(int $seller, string $currency, string $from, string $to): object
    {
        return DB::transaction(function () use ($seller, $currency, $from, $to) {
            app(FinancePolicyService::class)->lock();
            $q = DB::table('ledger_entries as e')->join('ledger_accounts as a', 'a.id', '=', 'e.account_id')->join('ledger_transactions as t', 't.id', '=', 'e.transaction_id')->where('a.seller_id', $seller)->where('a.currency', $currency)->where('a.account_key', 'like', 'finance:%')->where('t.sealed', true)->whereBetween('t.posted_at', [$from.' 00:00:00', $to.' 23:59:59']);
            $checkpoint = (int) (clone $q)->max('t.id');
            $old = DB::table('seller_statements')->where(['seller_id' => $seller, 'currency' => $currency, 'period_start' => $from, 'period_end' => $to, 'ledger_checkpoint' => $checkpoint])->first();
            if ($old) {
                return $old;
            }$csv = fopen('php://temp', 'w+');
            fputcsv($csv, ['Date', 'Journal reference', 'Source', 'Account', 'Order item', 'Debit '.$currency, 'Credit '.$currency], ',', '"', '');
            foreach ($q->orderBy('e.id')->get(['t.posted_at', 't.event_key', 't.source_type', 'a.type', 'e.order_item_id', 'e.debit', 'e.credit']) as $e) {
                fputcsv($csv, [(string) $e->posted_at, (string) $e->event_key, (string) $e->source_type, (string) $e->type, (string) $e->order_item_id, (string) $e->debit, (string) $e->credit], ',', '"', '');
            }
            fputcsv($csv, [], ',', '"', '');
            fputcsv($csv, ['Purchase allocations', 'Order item', 'Captured gross '.$currency, 'Commission '.$currency, 'Seller proceeds before actual costs '.$currency, 'Rule version', 'Policy version'], ',', '"', '');
            foreach (DB::table('commission_calculations as c')->join('order_items as i', 'i.id', '=', 'c.order_item_id')->where('i.seller_id', $seller)->where('c.currency', $currency)->whereBetween('c.created_at', [$from.' 00:00:00', $to.' 23:59:59'])->orderBy('c.id')->get(['c.*']) as $calculation) {
                $snapshot = json_decode($calculation->snapshot_json, true);
                fputcsv($csv, ['Purchase', (string) $calculation->order_item_id, $snapshot['gross_amount'], (string) $calculation->commission_amount, (string) $calculation->seller_proceeds, (string) $calculation->rule_version_id, (string) $calculation->policy_version_id], ',', '"', '');
            }
            rewind($csv);
            $bytes = stream_get_contents($csv);
            fclose($csv);
            $key = 'statements/'.$seller.'/'.Str::uuid().'.csv';
            abort_unless(Storage::disk(config('marketplace.private_disk'))->put($key, $bytes, ['visibility' => 'private']), 503, 'Statement storage unavailable.');
            $id = DB::table('seller_statements')->insertGetId(['seller_id' => $seller, 'currency' => $currency, 'period_start' => $from, 'period_end' => $to, 'ledger_checkpoint' => $checkpoint, 'storage_key' => $key, 'checksum' => hash('sha256', $bytes), 'generated_at' => now(), 'status' => 'ready']);
            foreach (DB::table('seller_members')->where('seller_id', $seller)->where('membership_status', 'active')->pluck('user_id') as $user) {
                DB::table('notifications')->insertOrIgnore(['id' => (string) Str::uuid(), 'type' => 'finance.statement_ready', 'notifiable_type' => User::class, 'notifiable_id' => $user, 'data' => json_encode(['title' => 'Seller statement ready', 'message' => $currency.' statement '.$from.' to '.$to.' is available.', 'path' => '/seller/statements']), 'created_at' => now(), 'updated_at' => now()]);
            }
            Audit::record('finance.statement_generated', 'statement:'.$id, ['seller_id' => $seller, 'currency' => $currency]);

            return DB::table('seller_statements')->find($id);
        });
    }
}
