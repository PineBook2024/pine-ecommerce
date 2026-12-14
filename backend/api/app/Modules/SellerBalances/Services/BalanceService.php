<?php

namespace App\Modules\SellerBalances\Services;

use App\Modules\DigitalDelivery\Services\EntitlementService;
use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Ledger\Services\LedgerService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class BalanceService
{
    public function amount(int $seller, string $currency, string $bucket, ?int $item = null): int
    {
        $entries = DB::table('ledger_entries as e')->join('ledger_accounts as a', 'a.id', '=', 'e.account_id')->join('ledger_transactions as t', 't.id', '=', 'e.transaction_id')->where('a.seller_id', $seller)->where('a.currency', $currency)->where('a.type', 'seller_'.$bucket)->where('a.account_key', 'like', 'finance:%')->where('t.sealed', true)->when($item !== null, fn ($q) => $q->where('e.order_item_id', $item))->get(['e.debit', 'e.credit']);
        $credit = $entries->sum(fn ($e) => Money::minor((string) $e->credit) - Money::minor((string) $e->debit));

        return $bucket === 'debt' ? -$credit : $credit;
    }

    public function summary(int $seller, string $currency): array
    {
        return DB::transaction(function () use ($seller, $currency) {
            app(FinancePolicyService::class)->lock();
            $out = ['seller_id' => $seller, 'currency' => $currency];
            foreach (['pending', 'held', 'available', 'in_transit', 'debt'] as $b) {
                $out[$b.'_amount'] = Money::decimal($this->amount($seller, $currency, $b));
            }
            $out['held_amount'] = Money::decimal($this->amount($seller, $currency, 'held') + $this->amount($seller, $currency, 'reserved'));
            $out['holds'] = DB::table('balance_holds')->where('seller_id', $seller)->where('currency', $currency)->where('status', 'active')->get(['id', 'order_item_id', 'reason', 'amount', 'release_at']);
            $out['ledger_checkpoint'] = (int) DB::table('ledger_transactions')->whereNotNull('event_key')->max('id');
            $out['mode'] = 'sandbox';
            $out['live_status'] = config('finance.live_gate');

            return $out;
        });
    }

    public function rebuild(int $seller, string $currency): array
    {
        return DB::transaction(function () use ($seller, $currency) {
            app(FinancePolicyService::class)->lock();
            $s = $this->summary($seller, $currency);
            DB::table('seller_balance_projections')->updateOrInsert(['seller_id' => $seller, 'currency' => $currency], [...array_intersect_key($s, array_flip(['pending_amount', 'held_amount', 'available_amount', 'in_transit_amount', 'debt_amount', 'ledger_checkpoint'])), 'created_at' => now(), 'updated_at' => now()]);

            return $s;
        });
    }

    public function deduct(int $seller, string $currency, int $amount, ?int $item = null, array $priority = ['pending', 'held', 'reserved', 'available']): array
    {
        $j = app(LedgerService::class);
        $lines = [];
        foreach ($priority as $bucket) {
            foreach ($this->partitions($seller, $currency, $bucket, $item) as $part) {
                $take = min($amount, max(0, $part['amount']));
                if ($take > 0) {
                    $lines[] = $j->line('seller_'.$bucket, $take, 0, $seller, $part['item']);
                    $amount -= $take;
                }if (! $amount) {
                    break;
                }
            }if (! $amount) {
                break;
            }
        }
        if ($amount > 0) {
            $lines[] = $j->line('seller_debt', $amount, 0, $seller, $item);
        }

        return $lines;
    }

    public function hold(int $seller, string $currency, int $amount, string $reason, string $key, ?int $item = null, ?string $release = null, ?int $actor = null): int
    {
        return DB::transaction(function () use ($seller, $currency, $amount, $reason, $key, $item, $release, $actor) {
            app(FinancePolicyService::class)->lock();
            $old = DB::table('balance_holds')->where('dedupe_key', $key)->first();
            if ($old) {
                abort_unless($old->seller_id === $seller && $old->currency === $currency && Money::minor((string) $old->amount) === $amount && $old->reason === $reason, 409, 'Hold idempotency conflict.');

                return $old->id;
            }
            if ($reason === 'manual_risk') {
                abort_if(DB::table('balance_holds')->where('seller_id', $seller)->where('currency', $currency)->where('status', 'active')->whereIn('reason', ['manual_risk', 'dispute'])->exists(), 409, 'An existing risk hold must be reviewed first.');
            }$available = max(0, $this->amount($seller, $currency, 'available', $item));
            $pending = max(0, $this->amount($seller, $currency, 'pending', $item));
            abort_unless($amount > 0 && $amount <= $available + $pending, 422, 'Hold exceeds unreserved proceeds.');
            $j = app(LedgerService::class);
            $debits = $this->deduct($seller, $currency, $amount, $item, ['available', 'pending']);
            $credits = array_map(fn ($l) => $j->line('seller_held', 0, $l['debit'], $seller, $l['order_item_id']), $debits);
            $tx = $j->journal('hold:'.$key, $currency, [...$debits, ...$credits], 'hold', $key);
            $id = DB::table('balance_holds')->insertGetId(['seller_id' => $seller, 'currency' => $currency, 'order_item_id' => $item, 'reason' => $reason, 'amount' => Money::decimal($amount), 'release_at' => $release, 'created_by' => $actor, 'dedupe_key' => $key, 'transaction_id' => $tx, 'created_at' => now(), 'updated_at' => now()]);
            foreach ($debits as $l) {
                DB::table('hold_allocations')->insert(['hold_id' => $id, 'order_item_id' => $l['order_item_id'], 'source_bucket' => substr($l['type'], 7), 'amount' => Money::decimal($l['debit'])]);
            }$this->rebuild($seller, $currency);
            Audit::record('finance.hold_created', 'balance_hold:'.$id, ['reason' => $reason]);

            return $id;
        });
    }

    public function releaseEligible(): void
    {
        DB::transaction(function () {
            app(FinancePolicyService::class)->lock();
            foreach (DB::table('commission_calculations')->orderBy('id')->cursor() as $calc) {
                $i = DB::table('order_items')->find($calc->order_item_id);
                $o = DB::table('orders')->find($i->order_id);
                $s = json_decode($calc->snapshot_json, true);
                $p = $s['policy'];
                $pending = $this->amount($i->seller_id, $o->currency, 'pending', $i->id);
                if (DB::table('ledger_transactions')->where('event_key', 'availability:'.$i->id)->exists() || $pending <= 0 || ! $this->canRelease($i, $o, $s)) {
                    continue;
                }$days = ($s['format'] ?? '') === 'pod' ? $p['physical_hold_days'] : $p['digital_hold_days'];
                if (now()->lt(Carbon::parse($o->placed_at ?? $o->created_at)->addDays($days))) {
                    continue;
                }
                $j = app(LedgerService::class);
                $reserve = intdiv($pending * $p['reserve_bps'] + 5000, 10000);
                $j->journal('availability:'.$i->id, $o->currency, [$j->line('seller_pending', $pending, 0, $i->seller_id, $i->id), $j->line('seller_available', 0, $pending - $reserve, $i->seller_id, $i->id), $j->line('seller_reserved', 0, $reserve, $i->seller_id, $i->id)], 'availability', (string) $i->id);
                if ($reserve) {
                    DB::table('balance_holds')->insertOrIgnore(['seller_id' => $i->seller_id, 'currency' => $o->currency, 'order_item_id' => $i->id, 'reason' => 'rolling_reserve', 'amount' => Money::decimal($reserve), 'release_at' => now()->addDays($p['reserve_days']), 'dedupe_key' => 'reserve:'.$i->id, 'created_at' => now(), 'updated_at' => now()]);
                }$this->recoverDebt($i->seller_id, $o->currency, 'availability:'.$i->id);
                $this->rebuild($i->seller_id, $o->currency);
            }
            foreach (DB::table('balance_holds')->where('status', 'active')->where('reason', 'rolling_reserve')->where('release_at', '<=', now())->get() as $h) {
                $i = DB::table('order_items')->find($h->order_item_id);
                $o = DB::table('orders')->find($i->order_id);
                $calc = DB::table('commission_calculations')->where('order_item_id', $i->id)->first();
                if (! $this->canRelease($i, $o, json_decode($calc->snapshot_json, true))) {
                    continue;
                }$n = min(Money::minor((string) $h->amount), max(0, $this->amount($h->seller_id, $h->currency, 'reserved', $h->order_item_id)));
                if ($n) {
                    $j = app(LedgerService::class);
                    $j->journal('hold-release:'.$h->id, $h->currency, [$j->line('seller_reserved', $n, 0, $h->seller_id, $h->order_item_id), $j->line('seller_available', 0, $n, $h->seller_id, $h->order_item_id)], 'hold_release', (string) $h->id);
                }DB::table('balance_holds')->where('id', $h->id)->update(['status' => 'released', 'released_at' => now(), 'updated_at' => now()]);
                $this->recoverDebt($h->seller_id, $h->currency, 'hold:'.$h->id);
                $this->rebuild($h->seller_id, $h->currency);
            }
        });
    }

    private function canRelease(object $i, object $o, array $s): bool
    {
        if (! app(EntitlementService::class)->paid($o) || Money::minor((string) $i->refunded_amount) > 0 || DB::table('disputes')->where('payment_id', DB::table('payments')->where('order_id', $o->id)->value('id'))->whereNull('final_outcome')->exists() || DB::table('balance_holds')->where('seller_id', $i->seller_id)->where('status', 'active')->whereIn('reason', ['dispute', 'manual_risk'])->exists()) {
            return false;
        }
        if ($s['policy']['fee_payer'] === 'seller' && ! DB::table('finance_cost_facts')->where('order_item_id', $i->id)->where('kind', 'payment_fee')->exists()) {
            return false;
        }
        if (($s['format'] ?? '') === 'pod') {
            return $i->fulfillment_status === 'delivered' && DB::table('shipments')->where('order_item_id', $i->id)->where('status', 'delivered')->exists() && ($s['policy']['pod_payer'] === 'platform' || DB::table('finance_cost_facts')->where('order_item_id', $i->id)->where('kind', 'pod_print')->exists());
        }

        return DB::table('digital_entitlements')->where('order_item_id', $i->id)->where('status', 'active')->exists();
    }

    public function partitions(int $seller, string $currency, string $bucket, ?int $item = null): array
    {
        $rows = DB::table('ledger_entries as e')->join('ledger_accounts as a', 'a.id', '=', 'e.account_id')->where('a.seller_id', $seller)->where('a.currency', $currency)->where('a.account_key', 'like', 'finance:%')->where('a.type', 'seller_'.$bucket)->when($item !== null, fn ($q) => $q->where('e.order_item_id', $item))->orderBy('e.id')->get(['e.order_item_id', 'e.debit', 'e.credit']);
        $groups = [];
        foreach ($rows as $e) {
            $k = $e->order_item_id ?? 'unattributed';
            $groups[$k] = ($groups[$k] ?? 0) + Money::minor((string) $e->credit) - Money::minor((string) $e->debit);
        }

        return collect($groups)->map(fn ($n, $id) => ['item' => $id === 'unattributed' ? null : (int) $id, 'amount' => $n])->filter(fn ($p) => $p['amount'] > 0)->values()->all();
    }

    public function releaseHold(int $id, string $reason): void
    {
        DB::transaction(function () use ($id, $reason) {
            app(FinancePolicyService::class)->lock();
            $h = DB::table('balance_holds')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($h->status === 'released') {
                return;
            }abort_unless($h->reason === 'manual_risk', 409, 'Only manual risk holds can be manually released; disputes and reserves follow policy.');
            $j = app(LedgerService::class);
            $lines = [];
            $remaining = [];
            foreach (DB::table('hold_allocations')->where('hold_id', $id)->get() as $a) {
                $key = $a->order_item_id ?? 'unattributed';
                $remaining[$key] ??= max(0, $this->amount($h->seller_id, $h->currency, 'held', $a->order_item_id));
                $n = min(Money::minor((string) $a->amount), $remaining[$key]);
                $remaining[$key] -= $n;
                if ($n) {
                    $lines[] = $j->line('seller_held', $n, 0, $h->seller_id, $a->order_item_id);
                    $lines[] = $j->line('seller_'.$a->source_bucket, 0, $n, $h->seller_id, $a->order_item_id);
                }
            }if ($lines) {
                $j->journal('manual-hold-release:'.$id, $h->currency, $lines, 'hold_release', (string) $id);
            }DB::table('balance_holds')->where('id', $id)->update(['status' => 'released', 'released_at' => now(), 'updated_at' => now()]);
            $this->rebuild($h->seller_id, $h->currency);
            Audit::record('finance.hold_released', 'balance_hold:'.$id, ['reason' => $reason]);
        });
    }

    public function recoverDebt(int $seller, string $currency, string $key): void
    {
        $debt = $this->amount($seller, $currency, 'debt');
        if ($debt <= 0) {
            return;
        }$j = app(LedgerService::class);
        $lines = $this->deduct($seller, $currency, min($debt, max(0, $this->amount($seller, $currency, 'available')) + max(0, $this->amount($seller, $currency, 'pending'))), null, ['available', 'pending']);
        $amount = array_sum(array_column($lines, 'debit'));
        if ($amount) {
            $lines[] = $j->line('seller_debt', 0, $amount, $seller);
            $j->journal('debt-offset:'.$key, $currency, $lines, 'debt_offset', $key);
        }
    }
}
