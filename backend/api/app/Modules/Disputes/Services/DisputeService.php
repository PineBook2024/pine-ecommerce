<?php

namespace App\Modules\Disputes\Services;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Ledger\Services\FinancePostingService;
use App\Modules\Ledger\Services\LedgerService;
use App\Modules\SellerBalances\Services\BalanceService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class DisputeService
{
    public function receive(array $e): void
    {
        if (! app(FinancePolicyService::class)->enabled()) {
            return;
        }
        DB::transaction(function () use ($e) {
            app(FinancePolicyService::class)->lock();
            $p = DB::table('payments')->where('provider_intent_id', $e['intent_id'] ?? null)->where('provider', 'stripe')->first() ?? abort(409, 'Disputed payment is not linked.');
            abort_unless(is_int($e['amount_minor']) && $e['amount_minor'] > 0 && $e['amount_minor'] <= Money::minor((string) $p->amount) && $e['currency'] === $p->currency, 422, 'Dispute amount or currency mismatch.');
            $capture = DB::table('financial_events')->where('payment_id', $p->id)->where('event_type', 'payment.captured')->first() ?? abort(409, 'Capture missing.');
            app(FinancePostingService::class)->process($capture->id);
            $d = DB::table('disputes')->where('provider_dispute_id', $e['reference'])->lockForUpdate()->first();
            if (! $d) {
                $id = DB::table('disputes')->insertGetId(['payment_id' => $p->id, 'provider_dispute_id' => $e['reference'], 'amount' => Money::decimal($e['amount_minor']), 'currency' => $p->currency, 'stage' => 'open', 'reason' => $e['reason'] ?? 'provider_dispute', 'deadline' => isset($e['deadline']) ? Carbon::createFromTimestampUTC($e['deadline']) : null, 'created_at' => now(), 'updated_at' => now()]);
                $d = DB::table('disputes')->find($id);
            }
            abort_unless($d->payment_id === $p->id && Money::minor((string) $d->amount) === $e['amount_minor'] && $d->currency === $e['currency'], 409, 'Dispute immutable identity conflict.');
            if ($d->final_outcome) {
                if (($e['outcome'] ?? null) && $e['outcome'] !== $d->final_outcome) {
                    app(FinancePolicyService::class)->exception('dispute-conflict:'.$d->id, $p->currency, 'dispute_outcome_conflict', 'Provider changed a final outcome. Review cash and post approved compensation.');
                }

                return;
            }
            $items = DB::table('order_items')->where('order_id', $p->order_id)->orderBy('id')->get();
            $weights = $items->mapWithKeys(fn ($i) => [$i->id => Money::minor((string) $i->item_total)])->all();
            $gross = Money::allocate($e['amount_minor'], $weights);
            $b = app(BalanceService::class);
            foreach ($items as $i) {
                $calc = DB::table('commission_calculations')->where('order_item_id', $i->id)->first();
                if (! $calc) {
                    app(FinancePolicyService::class)->exception('dispute-missing:'.$i->id, $p->currency, 'dispute_missing_purchase_policy', 'Review legacy/suspense allocation before attributing seller liability.', $i->seller_id);

                    continue;
                }
                $a = DB::table('dispute_allocations')->where('dispute_id', $d->id)->where('order_item_id', $i->id)->first();
                if (! $a) {
                    $parts = app(FinancePostingService::class)->remaining($i->id);
                    $potential = min($parts['seller'], intdiv($gross[$i->id] * Money::minor((string) $calc->seller_proceeds) + max(1, $weights[$i->id]) - 1, max(1, $weights[$i->id])));
                    $n = min($potential, max(0, $b->amount($i->seller_id, $p->currency, 'available', $i->id)) + max(0, $b->amount($i->seller_id, $p->currency, 'pending', $i->id)));
                    if (DB::table('balance_holds')->where('seller_id', $i->seller_id)->where('status', 'active')->where('reason', 'manual_risk')->exists() || DB::table('balance_holds')->where('order_item_id', $i->id)->where('status', 'active')->where('reason', 'dispute')->exists()) {
                        $n = 0;
                    }
                    if ($n) {
                        $b->hold($i->seller_id, $p->currency, $n, 'dispute', 'dispute:'.$d->id.':'.$i->id, $i->id);
                    }$aid = DB::table('dispute_allocations')->insertGetId(['dispute_id' => $d->id, 'order_item_id' => $i->id, 'liability_amount' => Money::decimal($gross[$i->id]), 'held_amount' => Money::decimal($n)]);
                    $a = DB::table('dispute_allocations')->find($aid);
                }
                if (($e['outcome'] ?? null) === 'lost') {
                    $remaining = app(FinancePostingService::class)->remaining($i->id);
                    $n = min($gross[$i->id], array_sum($remaining));
                    $parts = $n ? Money::allocate($n, $remaining) : ['seller' => 0, 'commission' => 0, 'tax' => 0, 'shipping' => 0];
                    if ($n) {
                        app(LedgerService::class)->journal('dispute-loss:'.$d->id.':'.$i->id, $p->currency, app(FinancePostingService::class)->lossLines($i, $p->currency, $parts), 'dispute_loss', (string) $d->id, DB::table('ledger_transactions')->where('event_key', 'sale:'.$i->id)->value('id'));
                    }DB::table('dispute_allocations')->where('id', $a->id)->update(['lost_amount' => Money::decimal($parts['seller']), 'lost_gross' => Money::decimal($n), 'financial_parts' => json_encode($parts)]);
                    $this->release($d->id, $i->id, $p->currency);
                } elseif (($e['outcome'] ?? null) === 'won') {
                    $this->release($d->id, $i->id, $p->currency);
                }$b->rebuild($i->seller_id, $p->currency);
            }
            $outcome = $e['outcome'] ?? null;
            DB::table('disputes')->where('id', $d->id)->update(['stage' => $outcome ? 'closed' : 'open', 'final_outcome' => $outcome, 'updated_at' => now()]);
            Audit::record('finance.dispute_event', 'dispute:'.$d->id, ['outcome' => $outcome ?? 'open']);
        });
    }

    private function release(int $dispute, int $item, string $currency): void
    {
        $h = DB::table('balance_holds')->where('dedupe_key', 'dispute:'.$dispute.':'.$item)->where('status', 'active')->first();
        if (! $h) {
            return;
        }$j = app(LedgerService::class);
        $b = app(BalanceService::class);
        $lines = [];
        $remaining = max(0, $b->amount($h->seller_id, $currency, 'held', $item));
        foreach (DB::table('hold_allocations')->where('hold_id', $h->id)->get() as $a) {
            $n = min(Money::minor((string) $a->amount), $remaining);
            $remaining -= $n;
            if ($n) {
                $lines[] = $j->line('seller_held', $n, 0, $h->seller_id, $item);
                $lines[] = $j->line('seller_'.$a->source_bucket, 0, $n, $h->seller_id, $item);
            }
        }
        if ($lines) {
            $j->journal('dispute-release:'.$h->id, $currency, $lines, 'dispute_release', (string) $dispute);
        }DB::table('balance_holds')->where('id', $h->id)->update(['status' => 'released', 'released_at' => now(), 'updated_at' => now()]);
    }
}
