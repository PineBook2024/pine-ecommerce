<?php

namespace App\Modules\Refunds\Services;

use App\Models\User;
use App\Modules\Checkout\Services\CommerceService;
use App\Modules\FinancialLedger\Jobs\PostFinancialEvent;
use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Orders\Services\FulfillmentService;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payments\Jobs\ProcessRefund;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RefundService
{
    public function request(Request $r, int $orderId, bool $admin = false): object
    {
        $d = $r->validate(['reason' => 'required|string|min:10|max:2000', 'items' => 'sometimes|array|min:1|max:50', 'items.*.order_item_id' => 'required|integer|min:1|distinct', 'items.*.amount' => ['required', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D']]);
        $key = $r->header('Idempotency-Key');
        abort_unless(is_string($key) && preg_match('/^[A-Za-z0-9_-]{16,100}$/D', $key), 422, 'Provide an Idempotency-Key.');

        return DB::transaction(function () use ($r, $orderId, $admin, $d, $key) {
            $order = DB::table('orders')->where('id', $orderId)->when(! $admin, fn ($q) => $q->where('customer_id', $r->user()->id))->first() ?? abort(404);
            DB::table('payments')->where('order_id', $orderId)->lockForUpdate()->first() ?? abort(409);
            $order = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first();
            $fingerprint = hash('sha256', json_encode(['order_id' => $orderId, ...$d]));
            $idemHash = hash('sha256', 'refund:'.$r->user()->id.':'.$key);
            $idem = DB::table('commerce_idempotency_keys')->where('key_hash', $idemHash)->first();
            if ($idem) {
                abort_unless(hash_equals($idem->request_fingerprint, $fingerprint), 409, 'Refund key has different input.');
            }
            $existing = DB::table('refunds')->where('idempotency_key', 'user:'.$r->user()->id.':'.$key)->first();
            if ($existing) {
                abort_unless($existing->order_id === $orderId && $existing->reason === $d['reason'], 409, 'Refund key has different input.');

                return $existing;
            }$payment = DB::table('payments')->where('order_id', $orderId)->lockForUpdate()->first() ?? abort(409);
            abort_unless($payment->provider === 'stripe' && in_array($payment->status, ['succeeded', 'partially_refunded'], true), 409, 'No refundable Phase 5 capture.');
            $allocations = $d['items'] ?? DB::table('order_items')->where('order_id', $orderId)->get()->map(fn ($i) => ['order_item_id' => $i->id, 'amount' => Money::decimal(Money::minor((string) $i->item_total) - Money::minor((string) $i->refunded_amount))])->all();
            if (! isset($d['items'])) {
                $allocations = array_values(array_filter($allocations, fn ($a) => Money::minor($a['amount']) > 0));
            }
            $total = 0;
            foreach ($allocations as $a) {
                $item = DB::table('order_items')->where('id', $a['order_item_id'])->where('order_id', $orderId)->lockForUpdate()->first() ?? abort(404);
                $held = DB::table('refund_items')->join('refunds', 'refunds.id', '=', 'refund_items.refund_id')->where('order_item_id', $item->id)->whereIn('refunds.status', ['requested', 'approved', 'submitted'])->get(['refund_items.amount'])->sum(fn ($v) => Money::minor((string) $v->amount));
                $amount = Money::minor($a['amount']);
                abort_unless($amount > 0 && $amount + $held + Money::minor((string) $item->refunded_amount) <= Money::minor((string) $item->item_total), 422, 'Refund exceeds unreserved item balance.');
                $total += $amount;
            }
            abort_unless($total > 0 && $total + Money::minor((string) $payment->refunded_amount) <= Money::minor((string) $payment->amount), 422, 'Refund exceeds captured amount.');
            $id = DB::table('refunds')->insertGetId(['order_id' => $orderId, 'payment_id' => $payment->id, 'reason' => trim(strip_tags($d['reason'])), 'amount' => Money::decimal($total), 'currency' => $order->currency, 'status' => 'requested', 'idempotency_key' => 'user:'.$r->user()->id.':'.$key, 'requested_by' => $r->user()->id, 'requested_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            foreach ($allocations as $a) {
                DB::table('refund_items')->insert(['refund_id' => $id, ...$a]);
            }DB::table('commerce_idempotency_keys')->insert(['key_hash' => $idemHash, 'actor_scope' => 'user:'.$r->user()->id, 'operation' => 'refund.request', 'request_fingerprint' => $fingerprint, 'result_reference' => (string) $id, 'expires_at' => now()->addDays(2)]);
            Audit::record('refund.requested', 'refund:'.$id, ['amount' => Money::decimal($total), 'order_id' => $orderId]);

            return DB::table('refunds')->find($id);
        });
    }

    public function approve(Request $r, int $id): object
    {
        $d = $r->validate(['version' => 'required|integer|min:1', 'reason' => 'required|string|min:10|max:2000']);

        return DB::transaction(function () use ($r, $id, $d) {
            $refund = DB::table('refunds')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if (in_array($refund->status, ['approved', 'submitted', 'succeeded'], true)) {
                return $refund;
            }abort_unless($refund->version === (int) $d['version'] && $refund->status === 'requested', 409, 'Refund state changed.');
            DB::table('refunds')->where('id', $id)->update(['status' => 'approved', 'approved_by' => $r->user()->id, 'version' => $refund->version + 1, 'updated_at' => now()]);
            Audit::record('refund.approved', 'refund:'.$id, ['reason' => $d['reason']]);
            ProcessRefund::dispatch($id)->afterCommit();

            return DB::table('refunds')->find($id);
        });
    }

    public function submit(int $id): void
    {
        app(CommerceService::class)->sandbox();
        $refund = DB::transaction(function () use ($id) {
            $r = DB::table('refunds')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($r->status === 'succeeded') {
                return $r;
            }abort_unless(in_array($r->status, ['approved', 'submitted'], true), 409);
            $approver = User::find($r->approved_by);
            abort_unless($approver && $approver->status === 'active' && $approver->hasVerifiedEmail() && $approver->can('refunds.manage') && $approver->two_factor_confirmed_at, 403, 'Refund approver access is no longer valid.');
            DB::table('refunds')->where('id', $id)->update(['status' => 'submitted', 'submitted_at' => $r->submitted_at ?? now(), 'updated_at' => now()]);

            return DB::table('refunds')->find($id);
        });
        if ($refund->status === 'succeeded') {
            return;
        }$p = DB::table('payments')->find($refund->payment_id);
        abort_unless($p->provider === 'stripe' && $p->provider_intent_id, 409, 'Provider capture reference is unavailable.');
        $result = app(PaymentGatewayInterface::class)->createRefund($p->provider_intent_id, Money::minor((string) $refund->amount), 'refund:'.$id);
        DB::table('refunds')->where('id', $id)->update(['provider_reference' => $result['reference'], 'updated_at' => now()]);
        Audit::record('refund.submitted', 'refund:'.$id, ['provider_reference' => $result['reference']]);
        $this->confirm(['reference' => $result['reference'], 'refund_status' => $result['status'], 'amount_minor' => $result['amount_minor'], 'intent_id' => $result['payment_reference'], 'currency' => $result['currency']]);
    }

    public function confirm(array $event): void
    {
        DB::transaction(function () use ($event) {
            $r = DB::table('refunds')->where('provider_reference', $event['reference'])->lockForUpdate()->first();
            if (! $r) {
                abort(409, 'Refund reference has not yet been linked. Retry the event.');
            }if ($r->status === 'succeeded') {
                return;
            }$p = DB::table('payments')->where('id', $r->payment_id)->lockForUpdate()->first();
            abort_unless($event['amount_minor'] === Money::minor((string) $r->amount) && $event['currency'] === $r->currency && $event['intent_id'] === $p->provider_intent_id, 422, 'Refund amount, currency or provider reference mismatch.');
            if (in_array($event['refund_status'], ['failed', 'canceled'], true)) {
                DB::table('refunds')->where('id', $r->id)->update(['status' => 'failed', 'failure_code' => 'provider_refund_failed', 'version' => $r->version + 1, 'updated_at' => now()]);
                Audit::record('refund.failed', 'refund:'.$r->id);

                return;
            }if ($event['refund_status'] !== 'succeeded') {
                return;
            }
            $amount = Money::minor((string) $r->amount);
            $refunded = Money::minor((string) $p->refunded_amount) + $amount;
            abort_unless($refunded <= Money::minor((string) $p->amount), 409, 'Captured refund balance exceeded.');
            foreach (DB::table('refund_items')->where('refund_id', $r->id)->get() as $a) {
                $item = DB::table('order_items')->where('id', $a->order_item_id)->lockForUpdate()->first();
                $balance = Money::minor((string) $item->refunded_amount) + Money::minor((string) $a->amount);
                abort_unless($balance <= Money::minor((string) $item->item_total), 409);
                DB::table('order_items')->where('id', $item->id)->update(['refunded_amount' => Money::decimal($balance), 'updated_at' => now()]);
            }
            $state = $refunded === Money::minor((string) $p->amount) ? 'refunded' : 'partially_refunded';
            DB::table('payments')->where('id', $p->id)->update(['refunded_amount' => Money::decimal($refunded), 'status' => $state, 'updated_at' => now()]);
            DB::table('orders')->where('id', $r->order_id)->update(['payment_status' => $state, 'updated_at' => now()]);
            DB::table('refunds')->where('id', $r->id)->update(['status' => 'succeeded', 'completed_at' => now(), 'failure_code' => null, 'version' => $r->version + 1, 'updated_at' => now()]);
            DB::table('financial_events')->insertOrIgnore(['order_id' => $r->order_id, 'payment_id' => $p->id, 'event_type' => 'payment.refunded', 'amount' => $r->amount, 'currency' => $r->currency, 'external_reference' => 'refund:stripe:'.$event['reference'], 'created_at' => now()]);
            Audit::record('refund.succeeded', 'refund:'.$r->id, ['amount' => $r->amount, 'provider_reference' => $event['reference']]);
            if (app(FinancePolicyService::class)->enabled()) {
                PostFinancialEvent::dispatch(DB::table('financial_events')->where('external_reference', 'refund:stripe:'.$event['reference'])->value('id'))->afterCommit();
            }
            app(FulfillmentService::class)->refund($r->order_id, DB::table('refund_items')->where('refund_id', $r->id)->pluck('order_item_id')->all(), 'confirmed_refund');
        });
    }
}
