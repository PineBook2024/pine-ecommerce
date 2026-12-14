<?php

namespace App\Modules\Payments\Services;

use App\Modules\Checkout\Services\CommerceService;
use App\Modules\Checkout\Services\QuoteService;
use App\Modules\FinancialLedger\Jobs\PostFinancialEvent;
use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Orders\Jobs\FulfillOrder;
use App\Modules\Orders\Services\FulfillmentService;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Refunds\Services\RefundService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class PaymentService
{
    public function __construct(private PaymentGatewayInterface $gateway) {}

    public function start(string $id): array
    {
        app(CommerceService::class)->sandbox();
        $session = DB::transaction(function () use ($id) {
            $s = DB::table('checkout_sessions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_unless($s->quote_id, 410, 'Legacy checkout is retired.');
            if ($s->status === 'completed') {
                return $s;
            }abort_unless(in_array($s->status, ['quoted', 'payment_pending'], true), 409, 'Checkout cannot start payment.');
            abort_if(now()->gte($s->expires_at), 410, 'Payment session expired.');
            $snapshot = app(CommerceService::class)->snapshot($s);
            abort_unless($snapshot['payment_channels_allowed'], 403, 'Native digital payment is blocked.');
            if ($s->status === 'quoted') {
                app(QuoteService::class)->revalidate(DB::table('checkout_quotes')->find($s->quote_id));
                $expires = now()->addMinutes(31);
                DB::table('checkout_sessions')->where('id', $id)->update(['expires_at' => $expires]);
                DB::table('coupon_reservations')->where('checkout_session_id', $id)->where('status', 'reserved')->update(['expires_at' => $expires, 'updated_at' => now()]);
                $s->expires_at = $expires->toIso8601String();
                DB::table('checkout_sessions')->where('id', $id)->update(['status' => 'payment_pending', 'updated_at' => now()]);
                $s->status = 'payment_pending';
                DB::table('payment_attempts')->insertOrIgnore(['checkout_session_id' => $id, 'provider_request_key' => 'checkout:'.$id, 'status' => 'pending', 'attempted_at' => now()]);
            }

            return $s;
        });
        if ($session->status === 'completed') {
            return app(CommerceService::class)->status($session);
        }
        if (! $session->hosted_url) {
            try {
                $result = $this->gateway->createOrReusePaymentSession($session, app(CommerceService::class)->snapshot($session), 'checkout:'.$id);
            } catch (\Throwable $e) {
                DB::table('payment_attempts')->where('provider_request_key', 'checkout:'.$id)->update(['status' => 'unknown', 'failure_code' => 'provider_unavailable']);
                Audit::record('payment.session_unknown', 'checkout:'.$id);
                if ($e instanceof HttpExceptionInterface) {
                    throw $e;
                }abort(503, 'Provider unavailable. Retry this same checkout session; do not create a new payment.');
            }
            DB::transaction(function () use ($id, $result) {
                $s = DB::table('checkout_sessions')->where('id', $id)->lockForUpdate()->first();
                abort_if($s->provider_reference && $s->provider_reference !== $result->reference, 409, 'Provider session conflict.');
                DB::table('checkout_sessions')->where('id', $id)->update(['provider_reference' => $result->reference, 'hosted_url' => Crypt::encryptString($result->hostedUrl), 'updated_at' => now()]);
                DB::table('payments')->where('checkout_session_id', $id)->whereNotIn('status', ['succeeded', 'partially_refunded', 'refunded'])->update(['payment_external_id' => $result->reference, 'status' => 'pending', 'updated_at' => now()]);
                DB::table('payment_attempts')->where('provider_request_key', 'checkout:'.$id)->update(['provider_reference' => $result->reference, 'status' => 'created', 'failure_code' => null]);
                Audit::record('payment.session_created', 'checkout:'.$id, ['provider_reference' => $result->reference]);
            });
        }
        $session = DB::table('checkout_sessions')->find($id);

        return [...app(CommerceService::class)->status($session), 'hosted_url' => Crypt::decryptString($session->hosted_url)];
    }

    public function reconcile(int $paymentId): array
    {
        $p = DB::table('payments')->find($paymentId) ?? abort(404);
        abort_unless($p->provider === 'stripe' && $p->checkout_session_id, 422, 'Only Phase 5 Stripe sandbox payments can be reconciled.');
        $s = DB::table('checkout_sessions')->find($p->checkout_session_id);
        if (! $s->provider_reference) {
            $this->start($s->id);
            $s = DB::table('checkout_sessions')->find($s->id);
        }try {
            $state = $this->gateway->retrievePaymentStatus($s->provider_reference);
        } catch (\Throwable) {
            DB::table('payments')->where('id', $paymentId)->update(['failure_code' => 'reconciliation_unavailable', 'updated_at' => now()]);
            abort(503, 'Provider status is unavailable.');
        }$state['type'] = 'reconciliation';
        $this->apply($state);
        Audit::record('payment.reconciled', 'payment:'.$paymentId, ['provider_reference' => $s->provider_reference, 'status' => $state['status']]);

        return app(CommerceService::class)->status(DB::table('checkout_sessions')->find($s->id));
    }

    public function apply(array $event): void
    {
        if ($event['status'] === 'refund') {
            app(RefundService::class)->confirm($event);

            return;
        }
        if ($event['status'] === 'dispute') {
            DB::transaction(function () use ($event) {
                $p = DB::table('payments')->where('provider_intent_id', $event['intent_id'])->lockForUpdate()->first();
                if (! $p) {
                    return;
                }$o = DB::table('orders')->where('id', $p->order_id)->lockForUpdate()->first();
                $inserted = DB::table('financial_events')->insertOrIgnore(['order_id' => $o->id, 'payment_id' => $p->id, 'event_type' => 'payment.dispute_received', 'amount' => '0.00', 'currency' => $p->currency, 'external_reference' => 'dispute:'.$event['event_id'], 'created_at' => now()]);
                if ($inserted) {
                    DB::table('orders')->where('id', $o->id)->update(['status' => 'exception', 'updated_at' => now()]);
                    DB::table('payments')->where('id', $p->id)->update(['failure_code' => 'dispute_review_required', 'updated_at' => now()]);
                    app(CommerceService::class)->history($o->id, $o->status, 'exception', 'Provider dispute intake; manual review required');
                    Audit::record('payment.dispute_received', 'payment:'.$p->id);
                    app(FulfillmentService::class)->refund($o->id, DB::table('order_items')->where('order_id', $o->id)->pluck('id')->all(), 'payment_dispute_hold');
                }
            });

            return;
        }
        if (! Str::isUuid($event['session_id'] ?? '')) {
            return;
        }
        DB::transaction(function () use ($event) {
            $s = DB::table('checkout_sessions')->where('id', $event['session_id'])->lockForUpdate()->first() ?? abort(404);
            $p = DB::table('payments')->where('checkout_session_id', $s->id)->lockForUpdate()->first() ?? abort(404);
            $order = DB::table('orders')->where('id', $p->order_id)->lockForUpdate()->first();
            abort_unless($p->provider === 'stripe' && $s->quote_id, 422, 'Wrong payment provider.');
            abort_if($s->provider_reference && $s->provider_reference !== $event['reference'], 422, 'Provider reference mismatch.');
            if (in_array($event['status'], ['pending', 'unknown'], true)) {
                return;
            }
            if (in_array($event['status'], ['failed', 'expired'], true)) {
                if (in_array($p->status, ['succeeded', 'partially_refunded', 'refunded'], true)) {
                    return;
                }app(CommerceService::class)->cancel($s->id, $event['status'] === 'failed' ? 'failed' : 'expired');

                return;
            }
            abort_unless($event['status'] === 'succeeded' && is_int($event['amount_minor']) && $event['amount_minor'] === Money::minor((string) $p->amount) && $event['currency'] === $p->currency, 422, 'Provider amount or currency mismatch.');
            if (in_array($p->status, ['succeeded', 'partially_refunded', 'refunded'], true)) {
                return;
            }
            $late = in_array($s->status, ['cancelled', 'expired', 'failed'], true) || now()->gte($s->expires_at);
            $reservations = DB::table('coupon_reservations')->where('checkout_session_id', $s->id)->lockForUpdate()->get();
            foreach ($reservations as $reservation) {
                if ($reservation->status !== 'reserved') {
                    $late = true;
                }
            }
            DB::table('payments')->where('id', $p->id)->update(['status' => 'succeeded', 'provider_intent_id' => $event['intent_id'] ?? null, 'payment_external_id' => $event['reference'], 'captured_at' => now(), 'failure_code' => $late ? 'capture_after_expiry_or_cancel' : null, 'updated_at' => now()]);
            DB::table('checkout_sessions')->where('id', $s->id)->update(['status' => $late ? 'exception' : 'completed', 'provider_reference' => $event['reference'], 'failure_code' => $late ? 'capture_after_expiry_or_cancel' : null, 'updated_at' => now()]);
            DB::table('orders')->where('id', $order->id)->update(['status' => $late ? 'exception' : 'confirmed', 'payment_status' => 'succeeded', 'updated_at' => now()]);
            DB::table('order_items')->where('order_id', $order->id)->update(['fulfillment_status' => $late ? 'on_hold' : 'fulfillment_pending', 'updated_at' => now()]);
            if (! $late) {
                foreach ($reservations as $reservation) {
                    DB::table('promotions')->where('id', $reservation->promotion_id)->lockForUpdate()->first();
                    DB::table('promotion_redemptions')->insertOrIgnore(['promotion_id' => $reservation->promotion_id, 'order_id' => $order->id, 'customer_id' => $s->user_id, 'redeemed_at' => now()]);
                    if ($reservation->coupon_id) {
                        $coupon = DB::table('coupons')->where('id', $reservation->coupon_id)->lockForUpdate()->first();
                        $inserted = DB::table('coupon_redemptions')->insertOrIgnore(['coupon_id' => $coupon->id, 'order_id' => $order->id, 'user_id' => $s->user_id, 'checkout_session_id' => $s->id, 'amount' => $reservation->amount, 'status' => 'redeemed', 'redeemed_at' => now()]);
                        if ($inserted) {
                            DB::table('coupons')->where('id', $coupon->id)->increment('redeemed');
                        }
                    }DB::table('coupon_reservations')->where('id', $reservation->id)->update(['status' => 'redeemed', 'updated_at' => now()]);
                }
                DB::table('cart_items')->where('cart_id', $s->cart_id)->delete();
                DB::table('carts')->where('id', $s->cart_id)->update(['status' => 'checked_out', 'version' => $s->cart_version + 1, 'updated_at' => now()]);
            }
            DB::table('financial_events')->insertOrIgnore(['order_id' => $order->id, 'payment_id' => $p->id, 'event_type' => 'payment.captured', 'amount' => $p->amount, 'currency' => $p->currency, 'external_reference' => 'capture:stripe:'.$event['reference'], 'created_at' => now()]);
            app(CommerceService::class)->history($order->id, $order->status, $late ? 'exception' : 'confirmed', 'Verified Stripe sandbox capture');
            Audit::record('payment.captured', 'order:'.$order->id, ['payment_id' => $p->id, 'exception' => $late]);
            if (app(FinancePolicyService::class)->enabled()) {
                PostFinancialEvent::dispatch(DB::table('financial_events')->where('external_reference', 'capture:stripe:'.$event['reference'])->value('id'))->afterCommit();
            }
            if (! $late) {
                FulfillOrder::dispatch($order->id)->afterCommit();
            }
        });
    }

    public function cancel(string $id, ?int $actor = null): void
    {
        $s = DB::table('checkout_sessions')->find($id) ?? abort(404);
        if ($s->provider_reference && $s->status === 'payment_pending') {
            $state = $this->gateway->retrievePaymentStatus($s->provider_reference);
            if ($state['status'] === 'succeeded') {
                $this->apply($state);
                abort(409, 'Payment succeeded. Request a refund instead.');
            }if ($state['status'] === 'pending') {
                $this->gateway->expire($s->provider_reference);
            }
        } elseif ($s->status === 'payment_pending') {
            abort(409, 'Payment outcome is unknown. Reconcile before cancelling.');
        }app(CommerceService::class)->cancel($id, 'cancelled', $actor);
    }
}
