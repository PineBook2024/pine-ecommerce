<?php

namespace App\Modules\Ledger\Services;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\SellerBalances\Services\BalanceService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;

class FinancePostingService
{
    public function process(int $id): void
    {
        if (! app(FinancePolicyService::class)->enabled()) {
            return;
        }
        DB::transaction(function () use ($id) {
            app(FinancePolicyService::class)->lock();
            $event = DB::table('financial_events')->find($id) ?? abort(404);
            DB::table('finance_event_postings')->insertOrIgnore(['financial_event_id' => $id, 'created_at' => now(), 'updated_at' => now()]);
            $post = DB::table('finance_event_postings')->where('financial_event_id', $id)->lockForUpdate()->first();
            if ($post->status === 'posted') {
                return;
            }
            if ($event->event_type === 'payment.captured') {
                $this->capture($event);
            } elseif ($event->event_type === 'payment.refunded') {
                $this->refund($event);
            }
            DB::table('finance_event_postings')->where('id', $post->id)->update(['status' => 'posted', 'posted_at' => now(), 'error_code' => null, 'updated_at' => now()]);
        });
    }

    private function capture(object $event): void
    {
        $order = DB::table('orders')->find($event->order_id);
        $p = DB::table('payments')->find($event->payment_id);
        abort_unless($p->captured_at && $p->provider === 'stripe', 409, 'Only verified Stripe captures enter Phase 7.');
        $j = app(LedgerService::class);
        foreach (DB::table('order_items')->where('order_id', $order->id)->orderBy('id')->get() as $i) {
            $s = json_decode($i->snapshot, true);
            $f = $s['finance'] ?? ['state' => 'missing'];
            $gross = Money::minor((string) $i->item_total);
            if ($gross === 0) {
                continue;
            }
            if (($f['state'] ?? '') !== 'approved' || $order->status === 'exception') {
                $j->journal('sale-suspense:'.$i->id, $order->currency, [$j->line('cash', $gross, 0, null, $i->id), $j->line('financial_suspense', 0, $gross, null, $i->id)], 'capture_suspense', (string) $i->id);
                app(FinancePolicyService::class)->exception('sale:'.$i->id, $order->currency, 'purchase_policy_missing', 'Review immutable purchase facts; do not apply a later commission rule retroactively.', $i->seller_id);

                continue;
            }
            $rule = DB::table('commission_rule_versions')->find($f['rule_version_id']);
            $policy = DB::table('finance_policy_versions')->find($f['policy_version_id']);
            abort_unless($rule?->state === 'approved' && $policy?->state === 'approved' && $f['currency'] === $order->currency, 409, 'Purchase policy snapshot is not approved.');
            $f['format'] = $s['fulfillment_method'];
            $f['title'] = $s['title'];
            $f['book_format'] = $s['format'];
            $f['gross_amount'] = (string) $i->item_total;
            $f['tax_amount'] = (string) $i->taxes;
            $f['shipping_amount'] = $s['shipping'] ?? '0.00';
            DB::table('commission_calculations')->insertOrIgnore(['order_item_id' => $i->id, 'rule_version_id' => $rule->id, 'policy_version_id' => $policy->id, 'basis_amount' => $f['basis_amount'], 'commission_amount' => $f['commission_amount'], 'seller_proceeds' => $f['seller_proceeds'], 'currency' => $order->currency, 'snapshot_json' => json_encode($f), 'created_at' => now()]);
            $j->journal('sale:'.$i->id, $order->currency, [$j->line('cash', $gross, 0, null, $i->id), $j->line('tax_liability', 0, Money::minor((string) $i->taxes), null, $i->id), $j->line('shipping_liability', 0, Money::minor($s['shipping'] ?? '0.00'), null, $i->id), $j->line('commission', 0, Money::minor($f['commission_amount']), null, $i->id), $j->line('seller_pending', 0, Money::minor($f['seller_proceeds']), $i->seller_id, $i->id)], 'capture', (string) $i->id);
            app(BalanceService::class)->recoverDebt($i->seller_id, $order->currency, 'capture:'.$i->id);
            app(BalanceService::class)->rebuild($i->seller_id, $order->currency);
        }Audit::record('finance.capture_posted', 'financial_event:'.$event->id);
    }

    public function remaining(int $item): array
    {
        $c = DB::table('commission_calculations')->where('order_item_id', $item)->first() ?? abort(409, 'Original purchase allocation has not been posted.');
        $s = json_decode($c->snapshot_json, true);
        $parts = ['seller' => Money::minor((string) $c->seller_proceeds), 'commission' => Money::minor((string) $c->commission_amount), 'tax' => Money::minor($s['tax_amount']), 'shipping' => Money::minor($s['shipping_amount'])];
        foreach (DB::table('refund_finance_allocations as a')->join('refund_items as r', 'r.id', '=', 'a.refund_item_id')->where('r.order_item_id', $item)->get(['a.*']) as $a) {
            foreach ($parts as $k => $v) {
                $parts[$k] -= Money::minor((string) $a->{$k.'_amount'});
            }
        }
        foreach (DB::table('dispute_allocations')->where('order_item_id', $item)->whereNotNull('financial_parts')->get() as $a) {
            foreach (json_decode($a->financial_parts, true) as $k => $v) {
                $parts[$k] -= $v;
            }
        }
        abort_if(min($parts) < 0, 409, 'Economic allocations exceed captured item amounts.');

        return $parts;
    }

    public function lossLines(object $item, string $currency, array $parts): array
    {
        $j = app(LedgerService::class);

        return [...app(BalanceService::class)->deduct($item->seller_id, $currency, $parts['seller'], $item->id), $j->line('commission', $parts['commission'], 0, null, $item->id), $j->line('tax_liability', $parts['tax'], 0, null, $item->id), $j->line('shipping_liability', $parts['shipping'], 0, null, $item->id), $j->line('cash', 0, array_sum($parts), null, $item->id)];
    }

    private function refund(object $event): void
    {
        $capture = DB::table('financial_events')->where('payment_id', $event->payment_id)->where('event_type', 'payment.captured')->first() ?? abort(409, 'Capture must precede refund posting.');
        $this->process($capture->id);
        $ref = DB::table('refunds')->where('provider_reference', substr($event->external_reference, strlen('refund:stripe:')))->where('status', 'succeeded')->first() ?? abort(409, 'Confirmed refund missing.');
        $order = DB::table('orders')->find($ref->order_id);
        $j = app(LedgerService::class);
        foreach (DB::table('refund_items')->where('refund_id', $ref->id)->get() as $a) {
            if (DB::table('refund_finance_allocations')->where('refund_item_id', $a->id)->exists()) {
                continue;
            }$i = DB::table('order_items')->find($a->order_item_id);
            $calc = DB::table('commission_calculations')->where('order_item_id', $i->id)->first();
            if (! $calc) {
                $n = Money::minor((string) $a->amount);
                $j->journal('refund-suspense:'.$a->id, $order->currency, [$j->line('financial_suspense', $n, 0, null, $i->id), $j->line('cash', 0, $n, null, $i->id)], 'refund_suspense', (string) $a->id);

                continue;
            }
            $remaining = $this->remaining($i->id);
            $n = min(Money::minor((string) $a->amount), array_sum($remaining));
            $parts = $n ? Money::allocate($n, $remaining) : ['seller' => 0, 'commission' => 0, 'tax' => 0, 'shipping' => 0];
            $overlap = Money::minor((string) $a->amount) - $n;
            $tx = $n ? $j->journal('refund:'.$a->id, $order->currency, $this->lossLines($i, $order->currency, $parts), 'refund', (string) $a->id, DB::table('ledger_transactions')->where('event_key', 'sale:'.$i->id)->value('id')) : DB::table('ledger_transactions')->where('event_key', 'sale:'.$i->id)->value('id');
            DB::table('refund_finance_allocations')->insert(['refund_item_id' => $a->id, 'seller_amount' => Money::decimal($parts['seller']), 'commission_amount' => Money::decimal($parts['commission']), 'tax_amount' => Money::decimal($parts['tax']), 'shipping_amount' => Money::decimal($parts['shipping']), 'gross_amount' => $a->amount, 'recognized_gross' => Money::decimal($n), 'dispute_offset' => Money::decimal($overlap), 'transaction_id' => $tx]);
            if ($overlap) {
                app(FinancePolicyService::class)->exception('refund-overlap:'.$a->id, $order->currency, 'refund_dispute_overlap', 'Reported refund overlaps a recognized dispute loss. Reconcile provider cash; approved compensation required for any additional actual debit.', $i->seller_id);
            }app(BalanceService::class)->rebuild($i->seller_id, $order->currency);
        }Audit::record('finance.refund_posted', 'financial_event:'.$event->id);
    }

    public function cost(int $itemId, string $kind, int $amount, string $reference, string $checksum): int
    {
        return DB::transaction(function () use ($itemId, $kind, $amount, $reference, $checksum) {
            app(FinancePolicyService::class)->lock();
            $old = DB::table('finance_cost_facts')->where('external_reference', $reference)->first();
            if ($old) {
                abort_unless($old->order_item_id === $itemId && $old->kind === $kind && Money::minor((string) $old->amount) === $amount && $old->source_checksum === $checksum, 409, 'Cost fact reference conflicts.');

                return $old->id;
            }
            $i = DB::table('order_items')->find($itemId) ?? abort(404);
            $c = DB::table('commission_calculations')->where('order_item_id', $itemId)->first() ?? abort(409, 'Purchase allocation missing.');
            $s = json_decode($c->snapshot_json, true);
            $o = DB::table('orders')->find($i->order_id);
            $j = app(LedgerService::class);
            $payer = $kind === 'payment_fee' ? $s['policy']['fee_payer'] : ($kind === 'pod_print' ? $s['policy']['pod_payer'] : 'platform');
            $estimate = 0;
            if ($kind === 'pod_print' || $kind === 'pod_shipping') {
                $q = DB::table('pod_quotes')->where('checkout_quote_reference', DB::table('checkout_sessions')->where('id', $o->checkout_session_id)->value('quote_id'))->where('sku_id', $i->sku_id)->first();
                $estimate = $q ? Money::minor((string) ($kind === 'pod_print' ? $q->print_cost : $q->shipping_cost)) : 0;
            }
            $lines = $payer === 'seller' ? app(BalanceService::class)->deduct($i->seller_id, $o->currency, $amount, $i->id) : [$j->line($kind === 'payment_fee' ? 'payment_fee_expense' : ($kind === 'pod_shipping' ? 'shipping_liability' : 'pod_expense'), $amount, 0, null, $i->id)];
            $tx = $amount ? $j->journal('cost:'.$reference, $o->currency, [...$lines, $j->line('cash', 0, $amount, null, $i->id)], 'provider_cost', $reference) : DB::table('ledger_transactions')->where('event_key', 'sale:'.$i->id)->value('id');
            $id = DB::table('finance_cost_facts')->insertGetId(['order_item_id' => $itemId, 'external_reference' => $reference, 'kind' => $kind, 'payer' => $payer, 'amount' => Money::decimal($amount), 'estimated_amount' => Money::decimal($estimate), 'variance' => Money::decimal($amount - $estimate), 'currency' => $o->currency, 'source_checksum' => $checksum, 'transaction_id' => $tx, 'created_at' => now()]);
            $this->exceptionCost($i, $o, $kind, $amount - $estimate, $id);
            app(BalanceService::class)->rebuild($i->seller_id, $o->currency);

            return $id;
        });
    }

    private function exceptionCost(object $i, object $o, string $kind, int $variance, int $id): void
    {
        if ($kind !== 'payment_fee' && $variance !== 0) {
            app(FinancePolicyService::class)->exception('cost-variance:'.$id, $o->currency, 'pod_invoice_variance', 'Review provider actual cost against the immutable quote; no purchase snapshot was changed.', $i->seller_id);
        }
    }
}
