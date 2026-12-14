<?php

namespace App\Modules\Payouts\Services;

use App\Models\User;
use App\Modules\DigitalDelivery\Services\EntitlementService;
use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Ledger\Services\LedgerService;
use App\Modules\Payouts\Contracts\PayoutAdapter;
use App\Modules\Payouts\Jobs\ExecutePayout;
use App\Modules\SellerBalances\Services\BalanceService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;

class PayoutService
{
    public function __construct(private PayoutAdapter $adapter) {}

    public function account(int $seller, string $currency): ?object
    {
        $a = DB::table('seller_payment_accounts')->where('seller_id', $seller)->where('provider', 'mock_payout')->where('payout_currency', $currency)->first();
        if (! $a) {
            return null;
        }$c = $this->adapter->getCapabilities($a->external_connected_account_id);
        DB::table('seller_payment_accounts')->where('id', $a->id)->update(['capabilities' => json_encode($c), 'capability_status' => $c['verified'] && $c['transfers'] && $c['payouts'] ? 'enabled' : 'restricted', 'verification_status' => $c['verified'] ? 'verified' : 'pending', 'onboarding_status' => $c['verified'] ? 'verified' : 'pending', 'verified_at' => $c['verified'] ? now() : null, 'updated_at' => now()]);

        return DB::table('seller_payment_accounts')->find($a->id);
    }

    public function onboard(int $seller, string $currency): array
    {
        $s = DB::table('sellers')->find($seller) ?? abort(404);
        $result = $this->adapter->createConnectedAccountSession($seller, $s->country, $currency);
        DB::table('seller_payment_accounts')->insertOrIgnore(['seller_id' => $seller, 'provider' => 'mock_payout', 'external_connected_account_id' => $result['account_id'], 'country' => $s->country, 'payout_currency' => $currency, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record('payout.mock_onboarding', 'seller:'.$seller, ['currency' => $currency]);

        return $result;
    }

    public function eligibility(int $seller, string $currency, ?int $excludePayout = null): array
    {
        $reasons = [];
        $s = DB::table('sellers')->find($seller);
        $policy = app(FinancePolicyService::class)->active();
        $b = app(BalanceService::class);
        $available = $b->amount($seller, $currency, 'available');
        $rules = $policy ? json_decode($policy->rules, true) : null;
        if (! $s || $s->status !== 'approved' || ! in_array($s->country, ['US', 'CA'], true)) {
            $reasons[] = 'seller_not_approved';
        }if (! $rules) {
            $reasons[] = 'approved_policy_missing';
        }
        if (! app(FinancePolicyService::class)->enabled() || config('finance.payout_mode') !== 'mock') {
            $reasons[] = 'provider_eligibility_blocked';
        }if (config('finance.kill_switch')) {
            $reasons[] = 'kill_switch_enabled';
        }
        $a = null;
        try {
            $a = $this->account($seller, $currency);
        } catch (\Throwable) {
            $reasons[] = 'capability_lookup_unavailable';
        }if (! $a || $a->verification_status !== 'verified' || $a->capability_status !== 'enabled') {
            $reasons[] = 'verified_connected_account_required';
        }
        if ($a && (($s->country === 'US' && $currency !== 'USD') || ($s->country === 'CA' && $currency !== 'CAD'))) {
            $reasons[] = 'unapproved_settlement_currency';
        }
        if ($b->amount($seller, $currency, 'debt') > 0) {
            $reasons[] = 'seller_debt';
        }
        if ($available < ($rules['minimum_minor'] ?? PHP_INT_MAX)) {
            $reasons[] = 'below_minimum';
        }
        if (DB::table('balance_holds')->where('seller_id', $seller)->where('currency', $currency)->where('status', 'active')->whereIn('reason', ['manual_risk', 'dispute'])->exists()) {
            $reasons[] = 'risk_hold';
        }
        if (DB::table('disputes as d')->join('payments as p', 'p.id', '=', 'd.payment_id')->join('order_items as i', 'i.order_id', '=', 'p.order_id')->where('i.seller_id', $seller)->where('d.currency', $currency)->whereNull('d.final_outcome')->exists()) {
            $reasons[] = 'open_dispute';
        }
        if (DB::table('refunds as r')->join('refund_items as ri', 'ri.refund_id', '=', 'r.id')->join('order_items as i', 'i.id', '=', 'ri.order_item_id')->where('i.seller_id', $seller)->where('r.currency', $currency)->whereIn('r.status', ['requested', 'approved', 'submitted'])->exists()) {
            $reasons[] = 'refund_pending';
        }
        if (DB::table('financial_events as e')->join('order_items as i', 'i.order_id', '=', 'e.order_id')->where('i.seller_id', $seller)->where('e.currency', $currency)->whereNotExists(fn ($q) => $q->selectRaw('1')->from('finance_event_postings as f')->whereColumn('f.financial_event_id', 'e.id')->where('f.status', 'posted'))->exists()) {
            $reasons[] = 'financial_events_pending';
        }
        foreach ($b->partitions($seller, $currency, 'available') as $part) {
            if (! $part['item']) {
                continue;
            }$i = DB::table('order_items')->find($part['item']);
            $o = DB::table('orders')->find($i->order_id);
            $format = json_decode($i->snapshot, true)['fulfillment_method'];
            if (! app(EntitlementService::class)->paid($o) || ($format === 'pod' && ! DB::table('shipments')->where('order_item_id', $i->id)->where('status', 'delivered')->exists()) || ($format === 'digital' && ! DB::table('digital_entitlements')->where('order_item_id', $i->id)->where('status', 'active')->exists())) {
                $reasons[] = 'fulfillment_review_required';
            }
        }
        $today = DB::table('payouts')->where('provider', 'mock_payout')->where('currency', $currency)->whereDate('requested_at', today())->when($excludePayout !== null, fn ($q) => $q->where('id', '<>', $excludePayout))->get(['amount']);
        $used = $today->sum(fn ($p) => Money::minor((string) $p->amount));
        if ($rules && ($used + $available > $rules['daily_limit_minor'] || $today->count() >= $rules['daily_count_limit'])) {
            $reasons[] = 'daily_or_velocity_limit';
        }

        return ['seller_id' => $seller, 'currency' => $currency, 'eligible' => $reasons === [], 'amount' => Money::decimal(max(0, $available)), 'reasons' => array_values(array_unique($reasons)), 'policy_version' => $policy?->id, 'mode' => 'mock', 'live_status' => config('finance.live_gate')];
    }

    public function batch(string $currency, array $sellers, string $key, int $actor, ?string $scheduled = null): object
    {
        return DB::transaction(function () use ($currency, $sellers, $key, $actor, $scheduled) {
            app(FinancePolicyService::class)->sandbox();
            app(FinancePolicyService::class)->lock();
            sort($sellers);
            $sellers = array_values(array_unique($sellers));
            $hash = hash('sha256', json_encode([$currency, $sellers, $scheduled]));
            $old = DB::table('payout_batches')->where('idempotency_key', $key)->first();
            if ($old) {
                abort_unless($old->created_by === $actor && $old->request_hash === $hash, 409, 'Batch idempotency conflict.');

                return $old;
            }$policy = app(FinancePolicyService::class)->active() ?? abort(409, 'Approve a sandbox finance policy first.');
            $candidates = [];
            foreach ($sellers as $seller) {
                $candidates[] = $this->eligibility($seller, $currency);
            }
            $id = DB::table('payout_batches')->insertGetId(['currency' => $currency, 'policy_version' => $policy->id, 'scheduled_at' => $scheduled ?? now(), 'created_by' => $actor, 'idempotency_key' => $key, 'request_hash' => $hash, 'candidate_snapshot' => json_encode($candidates), 'created_at' => now(), 'updated_at' => now()]);
            foreach ($candidates as $c) {
                if ($c['eligible']) {
                    DB::table('payouts')->insert(['seller_id' => $c['seller_id'], 'batch_id' => $id, 'provider' => 'mock_payout', 'amount' => $c['amount'], 'currency' => $currency, 'status' => 'dry_run', 'idempotency_key' => 'phase7:payout:'.$id.':'.$c['seller_id'].':'.$currency, 'created_at' => now(), 'updated_at' => now()]);
                }
            }
            Audit::record('payout.batch_dry_run', 'payout_batch:'.$id, ['currency' => $currency]);

            return DB::table('payout_batches')->find($id);
        });
    }

    private function signature(object $batch, int $actor): string
    {
        return hash_hmac('sha256', $batch->id.':'.$batch->currency.':'.$batch->policy_version.':'.$batch->candidate_snapshot.':'.$actor, config('app.key'));
    }

    public function approve(int $id, int $actor): object
    {
        return DB::transaction(function () use ($id, $actor) {
            app(FinancePolicyService::class)->sandbox();
            app(FinancePolicyService::class)->lock();
            $batch = DB::table('payout_batches')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($batch->approval_status === 'approved') {
                return $batch;
            }abort_if($batch->created_by === $actor, 403, 'Batch creator cannot approve their own payout.');
            $rows = DB::table('payouts')->where('batch_id', $id)->get();
            abort_if($rows->isEmpty(), 409, 'Dry run has no eligible payouts.');
            foreach ($rows as $p) {
                $e = $this->eligibility($p->seller_id, $p->currency);
                abort_unless($e['eligible'] && Money::minor($e['amount']) === Money::minor((string) $p->amount) && $e['policy_version'] === $batch->policy_version, 409, 'Eligibility or amount changed. Generate a new dry run.');
            }
            DB::table('payout_batches')->where('id', $id)->update(['approval_status' => 'approved', 'approved_by' => $actor, 'approval_signature' => $this->signature($batch, $actor), 'status' => 'approved', 'updated_at' => now()]);
            Audit::record('payout.batch_approved', 'payout_batch:'.$id);

            return DB::table('payout_batches')->find($id);
        });
    }

    private function authorized(object $batch): void
    {
        $approver = User::find($batch->approved_by);
        abort_unless($batch->approval_status === 'approved' && $batch->approved_by !== $batch->created_by && $batch->approval_signature && hash_equals($batch->approval_signature, $this->signature($batch, $batch->approved_by)) && $approver && $approver->status === 'active' && $approver->hasVerifiedEmail() && $approver->two_factor_confirmed_at && $approver->can('finance.approve'), 403, 'Financial approval is missing, invalid or no longer authorized.');
    }

    public function executeBatch(int $id): void
    {
        DB::transaction(function () use ($id) {
            app(FinancePolicyService::class)->sandbox();
            abort_if(config('finance.kill_switch'), 503, 'Payout kill switch is enabled.');
            $batch = DB::table('payout_batches')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            $this->authorized($batch);
            abort_if(now()->lt($batch->scheduled_at), 409, 'Scheduled batch is not due.');
            foreach (DB::table('payouts')->where('batch_id', $id)->pluck('id') as $p) {
                ExecutePayout::dispatch($p)->afterCommit();
            }Audit::record('payout.batch_execution_queued', 'payout_batch:'.$id);
        });
    }

    private function reservedLines(object $p): array
    {
        return DB::table('ledger_entries as e')->join('ledger_accounts as a', 'a.id', '=', 'e.account_id')->join('ledger_transactions as t', 't.id', '=', 'e.transaction_id')->where('t.event_key', 'payout-reserve:'.$p->id)->where('a.type', 'seller_in_transit')->get(['e.order_item_id', 'e.credit'])->map(fn ($e) => ['item' => $e->order_item_id, 'amount' => Money::minor((string) $e->credit)])->all();
    }

    public function execute(int $id): void
    {
        $p = DB::transaction(function () use ($id) {
            app(FinancePolicyService::class)->sandbox();
            abort_if(config('finance.kill_switch'), 503, 'Payout kill switch is enabled.');
            app(FinancePolicyService::class)->lock();
            $p = DB::table('payouts')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if (in_array($p->status, ['settled', 'failed', 'returned', 'failed_awaiting_return'], true)) {
                return $p;
            }$batch = DB::table('payout_batches')->find($p->batch_id);
            $this->authorized($batch);
            abort_if(now()->lt($batch->scheduled_at), 409, 'Batch is not due.');
            $candidate = collect(json_decode($batch->candidate_snapshot, true))->firstWhere('seller_id', $p->seller_id);
            abort_unless($candidate && $candidate['eligible'] && Money::minor($candidate['amount']) === Money::minor((string) $p->amount) && $candidate['currency'] === $p->currency, 409, 'Payout differs from approved candidate.');
            if (! $p->reserved) {
                $e = $this->eligibility($p->seller_id, $p->currency, $p->id);
                abort_unless($e['eligible'] && Money::minor($e['amount']) === Money::minor((string) $p->amount) && $e['policy_version'] === $batch->policy_version, 409, 'Execution eligibility changed.');
                $b = app(BalanceService::class);
                $j = app(LedgerService::class);
                $debits = $b->deduct($p->seller_id, $p->currency, Money::minor((string) $p->amount), null, ['available']);
                abort_if(collect($debits)->contains(fn ($l) => $l['type'] === 'seller_debt'), 409, 'Available funds changed.');
                $credits = array_map(fn ($l) => $j->line('seller_in_transit', 0, $l['debit'], $p->seller_id, $l['order_item_id']), $debits);
                $j->journal('payout-reserve:'.$id, $p->currency, [...$debits, ...$credits], 'payout_reservation', (string) $id);
                DB::table('payouts')->where('id', $id)->update(['reserved' => true, 'status' => 'transferring', 'requested_at' => now(), 'request_fingerprint' => hash('sha256', $p->idempotency_key.':'.$p->amount.':'.$p->currency), 'updated_at' => now()]);
            }
            DB::table('payouts')->where('id', $id)->increment('attempt_count');
            app(BalanceService::class)->rebuild($p->seller_id, $p->currency);

            return DB::table('payouts')->find($id);
        });
        if (in_array($p->status, ['settled', 'failed', 'returned', 'failed_awaiting_return'], true)) {
            return;
        }
        try {
            $account = $this->account($p->seller_id, $p->currency) ?? abort(409, 'Payout account unavailable.');
            $ref = $account->external_connected_account_id;
            $transfer = $this->adapter->getTransfer($p->idempotency_key.':transfer');
            if (! $transfer) {
                $risk = $this->eligibility($p->seller_id, $p->currency, $p->id);
                abort_if(array_diff($risk['reasons'], ['below_minimum', 'daily_or_velocity_limit']) !== [], 409, 'New transfer blocked by changed risk or capability.');
                $transfer = $this->adapter->createTransfer($ref, Money::minor((string) $p->amount), $p->currency, $p->idempotency_key.':transfer');
            }DB::table('payouts')->where('id', $id)->whereNull('provider_transfer_id')->update(['provider_transfer_id' => $transfer['id'], 'provider_reference' => $transfer['id'], 'transfer_state' => 'requested', 'updated_at' => now()]);
            $p = DB::table('payouts')->find($id);
            if ($p->transfer_state === 'paid') {
                $out = $this->adapter->getPayout($p->idempotency_key.':bank');
                if (! $out) {
                    $risk = $this->eligibility($p->seller_id, $p->currency, $p->id);
                    $blocking = array_diff($risk['reasons'], ['below_minimum', 'daily_or_velocity_limit']);
                    abort_if($blocking !== [], 409, 'New bank payout blocked by changed risk or capability. Reconcile the existing transfer first.');
                    $out = $this->adapter->createPayout($transfer['id'], $ref, Money::minor((string) $p->amount), $p->currency, $p->idempotency_key.':bank');
                }DB::table('payouts')->where('id', $id)->whereNull('provider_payout_id')->update(['provider_payout_id' => $out['id'], 'payout_state' => 'requested', 'status' => 'requested', 'updated_at' => now()]);
            }
            Audit::record('payout.provider_request', 'payout:'.$id, ['mode' => 'mock']);
        } catch (\Throwable $e) {
            app(FinancePolicyService::class)->exception('payout:'.$id, $p->currency, 'payout_outcome_unknown', 'Keep funds reserved. Look up existing transfer/payout keys before retry.', $p->seller_id);
            DB::table('payouts')->where('id', $id)->update(['failure_code' => 'provider_reconciliation_required', 'updated_at' => now()]);
            throw $e;
        }
    }

    public function event(array $e): void
    {
        DB::transaction(function () use ($e) {
            app(FinancePolicyService::class)->lock();
            if ($e['type'] === 'account.updated') {
                $a = DB::table('seller_payment_accounts')->where('external_connected_account_id', $e['account'])->where('provider', 'mock_payout')->first() ?? abort(409, 'Account is not linked.');
                abort_unless($e['reference'] === $a->external_connected_account_id && $e['country'] === $a->country && $e['currency'] === $a->payout_currency, 422, 'Account metadata mismatch.');
                $record = DB::table('mock_finance_records')->where('external_id', $e['account'])->first();
                $data = json_decode($record->payload, true);
                $data['verified'] = $e['verified'];
                $data['transfers'] = $e['verified'];
                $data['payouts'] = $e['verified'];
                DB::table('mock_finance_records')->where('record_key', $record->record_key)->update(['payload' => json_encode($data)]);
                $this->account($a->seller_id, $a->payout_currency);

                return;
            }
            $isTransfer = str_starts_with($e['type'], 'transfer.');
            $p = DB::table('payouts')->where($isTransfer ? 'provider_transfer_id' : 'provider_payout_id', $e['reference'])->lockForUpdate()->first() ?? abort(409, 'Provider reference is not linked yet; retry after lookup.');
            $a = DB::table('seller_payment_accounts')->where('seller_id', $p->seller_id)->where('payout_currency', $p->currency)->where('provider', 'mock_payout')->first();
            abort_unless($p->provider === 'mock_payout' && $p->reserved && $e['currency'] === $p->currency && $e['amount_minor'] === Money::minor((string) $p->amount) && $e['account'] === $a?->external_connected_account_id, 422, 'Payout amount, account or currency mismatch.');
            $new = DB::table('payout_events')->insertOrIgnore(['payout_id' => $p->id, 'provider_event_id' => $e['event_id'], 'type' => $e['type'], 'payload_reference' => json_encode($e), 'recorded_at' => now()]);
            if (! $new) {
                return;
            }$j = app(LedgerService::class);
            $parts = $this->reservedLines($p);
            $status = $p->status;
            if ($e['type'] === 'transfer.paid') {
                if (! in_array($status, ['settled', 'returned', 'failed', 'failed_awaiting_return'], true)) {
                    DB::table('payouts')->where('id', $p->id)->update(['transfer_state' => 'paid', 'failure_code' => null, 'updated_at' => now()]);
                    ExecutePayout::dispatch($p->id)->afterCommit();
                }
            } elseif ($e['type'] === 'payout.paid') {
                if (in_array($status, ['requested', 'transferring', 'failed_awaiting_return'], true)) {
                    $lines = [];
                    foreach ($parts as $x) {
                        $lines[] = $j->line('seller_in_transit', $x['amount'], 0, $p->seller_id, $x['item']);
                    }$lines[] = $j->line('cash', 0, Money::minor((string) $p->amount));
                    $j->journal('payout-settled:'.$p->id, $p->currency, $lines, 'payout_settled', (string) $p->id);
                    DB::table('payouts')->where('id', $p->id)->update(['status' => 'settled', 'payout_state' => 'paid', 'settled_at' => now(), 'failure_code' => null, 'updated_at' => now()]);
                }
            } elseif (in_array($e['type'], ['transfer.failed', 'transfer.returned', 'payout.returned'], true)) {
                if ($status !== 'returned' && $status !== 'failed') {
                    $settled = $status === 'settled';
                    $lines = [];
                    foreach ($parts as $x) {
                        if (! $settled) {
                            $lines[] = $j->line('seller_in_transit', $x['amount'], 0, $p->seller_id, $x['item']);
                        }$lines[] = $j->line('seller_available', 0, $x['amount'], $p->seller_id, $x['item']);
                    }if ($settled) {
                        $lines[] = $j->line('cash', Money::minor((string) $p->amount), 0);
                    }$j->journal('payout-return:'.$p->id, $p->currency, $lines, 'payout_return', (string) $p->id);
                    DB::table('payouts')->where('id', $p->id)->update(['status' => $e['type'] === 'transfer.failed' ? 'failed' : 'returned', 'payout_state' => 'returned', 'failure_code' => 'provider_return_review', 'updated_at' => now()]);
                    $this->restrictAccount($a);
                    app(FinancePolicyService::class)->exception('payout-return:'.$p->id, $p->currency, 'payout_returned', 'Provider returned funds; verify account and reconcile before another batch.', $p->seller_id);
                }
            } elseif ($e['type'] === 'payout.failed' && ! in_array($status, ['returned', 'failed'], true)) {
                DB::table('payouts')->where('id', $p->id)->update(['status' => $status === 'settled' ? 'settled' : 'failed_awaiting_return', 'payout_state' => $status === 'settled' ? 'paid' : 'failed', 'failure_code' => 'bank_failure_requires_transfer_return', 'updated_at' => now()]);
                $this->restrictAccount($a);
                app(FinancePolicyService::class)->exception('payout-failed:'.$p->id, $p->currency, 'bank_payout_failed', 'Transfer is not a bank payout. Reconcile provider-held funds; await verified return.', $p->seller_id);
            }
            app(BalanceService::class)->recoverDebt($p->seller_id, $p->currency, 'payout-event:'.$e['event_id']);
            app(BalanceService::class)->rebuild($p->seller_id, $p->currency);
            Audit::record('payout.verified_event', 'payout:'.$p->id, ['event_type' => $e['type'], 'mode' => 'mock']);
        });
    }

    private function restrictAccount(object $a): void
    {
        $r = DB::table('mock_finance_records')->where('external_id', $a->external_connected_account_id)->first();
        $d = json_decode($r->payload, true);
        $d['verified'] = false;
        $d['payouts'] = false;
        DB::table('mock_finance_records')->where('record_key', $r->record_key)->update(['payload' => json_encode($d)]);
        $this->account($a->seller_id, $a->payout_currency);
    }
}
