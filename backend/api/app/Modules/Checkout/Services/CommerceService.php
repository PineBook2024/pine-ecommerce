<?php

namespace App\Modules\Checkout\Services;

use App\Modules\Cart\Services\CartService;
use App\Shared\Audit;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CommerceService
{
    public function sandbox(): void
    {
        abort_unless(app()->environment(['local', 'testing']) && config('commerce.enabled') && ! config('commerce.live_enabled'), 503, 'Sandbox commerce is disabled. Live payments are not enabled.');
    }

    public function snapshot(object $s): array
    {
        $data = json_decode($s->totals_snapshot, true, 512, JSON_THROW_ON_ERROR);
        abort_unless(isset($data['encrypted']), 410, 'Legacy checkout cannot be resumed.');

        return json_decode(Crypt::decryptString($data['encrypted']), true, 512, JSON_THROW_ON_ERROR);
    }

    public function owned(Request $r, string $id, bool $lock = false): object
    {
        $u = app(CartService::class)->user($r);
        abort_unless($u, 401);
        $q = DB::table('checkout_sessions')->where('id', $id)->where('user_id', $u->id);
        if ($lock) {
            $q->lockForUpdate();
        }

        return $q->first() ?? abort(404);
    }

    public function start(Request $r, string $quoteId, string $key): array
    {
        $this->sandbox();
        $u = app(CartService::class)->user($r);
        abort_unless($u && $u->hasVerifiedEmail(), 403, 'Sign in and verify email before payment. Guest carts can be merged after sign in.');
        abort_unless(preg_match('/^[A-Za-z0-9_-]{16,100}$/D', $key), 422, 'Provide a valid Idempotency-Key.');

        return DB::transaction(function () use ($r, $u, $quoteId, $key) {
            DB::table('users')->where('id', $u->id)->lockForUpdate()->first();
            $existing = DB::table('checkout_sessions')->where('user_id', $u->id)->where('idempotency_key', $key)->first();
            if ($existing) {
                abort_unless($existing->quote_id === $quoteId, 409, 'Idempotency key has different input.');

                return $this->status($existing);
            }
            $quote = app(QuoteService::class)->owned($r, $quoteId, true);
            abort_unless($quote->user_id === $u->id, 403, 'Merge your guest cart and obtain a signed-in quote.');
            $snapshot = app(QuoteService::class)->revalidate($quote);
            abort_unless($snapshot['payment_channels_allowed'], 403, 'Digital or mixed native checkout is blocked pending app-store policy approval.');
            $sameQuote = DB::table('checkout_sessions')->where('quote_id', $quoteId)->where('user_id', $u->id)->first();
            if ($sameQuote) {
                return $this->status($sameQuote);
            }abort_if(DB::table('checkout_sessions')->where('cart_id', $quote->cart_id)->whereIn('status', ['quoted', 'payment_pending'])->where('expires_at', '>', now())->exists(), 409, 'An active checkout already exists. Cancel or recover it.');
            $id = (string) Str::uuid();
            $expires = now()->addMinutes(31);
            DB::table('checkout_sessions')->insert(['id' => $id, 'user_id' => $u->id, 'cart_id' => $quote->cart_id, 'cart_version' => $quote->cart_version, 'quote_id' => $quoteId, 'market' => $quote->market, 'channel' => $quote->channel, 'currency' => $quote->currency, 'totals_snapshot' => json_encode(['encrypted' => Crypt::encryptString(json_encode($snapshot))]), 'status' => 'quoted', 'idempotency_key' => $key, 'request_hash' => hash('sha256', $quoteId), 'expires_at' => $expires, 'created_at' => now(), 'updated_at' => now()]);
            $order = DB::table('orders')->insertGetId(['order_number' => 'BM-'.Str::upper(Str::random(14)), 'checkout_session_id' => $id, 'customer_id' => $u->id, 'currency' => $quote->currency, ...array_intersect_key($snapshot, array_flip(['subtotal', 'taxes', 'shipping', 'discounts', 'total'])), 'status' => 'pending_payment', 'payment_status' => 'pending', 'placed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            foreach ($snapshot['items'] as $line) {
                DB::table('order_items')->insert(['order_id' => $order, 'seller_id' => $line['seller_id'], 'sku_id' => $line['sku_id'], 'edition_id' => $line['edition_id'], 'snapshot' => json_encode($line), 'quantity' => $line['quantity'], 'unit_price' => $line['unit_price'], 'taxes' => $line['taxes'], 'discounts' => $line['discounts'], 'item_total' => $line['item_total'], 'fulfillment_status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
            }
            if ($snapshot['address']) {
                DB::table('order_addresses')->insert(['order_id' => $order, 'type' => 'shipping', 'snapshot' => json_encode(['encrypted' => Crypt::encryptString(json_encode($snapshot['address']))])]);
            }
            DB::table('payments')->insert(['order_id' => $order, 'checkout_session_id' => $id, 'provider' => 'stripe', 'payment_external_id' => 'unbound:'.$id, 'amount' => $snapshot['total'], 'currency' => $quote->currency, 'status' => 'requires_payment_method', 'created_at' => now(), 'updated_at' => now()]);
            $this->reserve($id, $u->id, $snapshot, $expires);
            DB::table('commerce_idempotency_keys')->insert(['key_hash' => hash('sha256', 'checkout:'.$u->id.':'.$key), 'actor_scope' => 'user:'.$u->id, 'operation' => 'checkout.start', 'request_fingerprint' => hash('sha256', $quoteId), 'result_reference' => $id, 'expires_at' => now()->addDays(2)]);
            $this->history($order, null, 'pending_payment', 'Customer confirmed the server quote', $u->id);
            Audit::record('checkout.started', 'checkout:'.$id, ['order_id' => $order, 'currency' => $quote->currency, 'total' => $snapshot['total']]);

            return $this->status(DB::table('checkout_sessions')->find($id));
        });
    }

    public function reserve(string $session, int $user, array $snapshot, object $expires): void
    {
        $ids = $snapshot['promotion_ids'];
        sort($ids);
        foreach ($ids as $id) {
            $p = DB::table('promotions')->where('id', $id)->lockForUpdate()->first() ?? abort(409);
            abort_unless($p->approved_at && in_array($p->status, ['active', 'scheduled'], true) && now()->gte($p->starts_at) && now()->lt($p->ends_at), 409, 'Promotion changed. Requote.');
            $uses = DB::table('promotion_redemptions')->where('promotion_id', $id);
            $held = DB::table('coupon_reservations')->where('promotion_id', $id)->where('status', 'reserved')->where('expires_at', '>', now());
            if ($p->max_uses !== null) {
                abort_if((clone $uses)->count() + (clone $held)->count() >= $p->max_uses, 409, 'Promotion usage limit reached or reserved.');
            }if ($p->per_customer_limit !== null) {
                abort_if((clone $uses)->where('customer_id', $user)->count() + (clone $held)->where('customer_id', $user)->count() >= $p->per_customer_limit, 409, 'Customer promotion limit reached.');
            }
            $coupon = DB::table('coupons')->where('promotion_id', $id)->lockForUpdate()->first();
            if ($coupon) {
                abort_unless($snapshot['coupon'] === $coupon->normalized_code && $coupon->status === 'active' && now()->lt($coupon->valid_until), 409, 'Coupon changed.');
                $count = DB::table('coupon_redemptions')->where('coupon_id', $coupon->id)->count();
                $heldCount = (clone $held)->where('coupon_id', $coupon->id)->count();
                abort_if($count + $heldCount >= $coupon->max_redemptions, 409, 'Coupon exhausted or reserved.');
                if ($coupon->per_customer_limit !== null) {
                    abort_if(DB::table('coupon_redemptions')->where('coupon_id', $coupon->id)->where('user_id', $user)->count() + (clone $held)->where('customer_id', $user)->count() >= $coupon->per_customer_limit, 409, 'Coupon customer limit reached.');
                }
            }
            DB::table('coupon_reservations')->insert(['coupon_id' => $coupon?->id, 'promotion_id' => $id, 'customer_id' => $user, 'checkout_session_id' => $session, 'amount' => $snapshot['discounts'], 'expires_at' => $expires, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    public function history(int $order, ?string $old, string $new, string $reason, ?int $actor = null): void
    {
        DB::table('order_status_history')->insert(['order_id' => $order, 'old_status' => $old, 'new_status' => $new, 'reason' => $reason, 'actor_id' => $actor, 'created_at' => now()]);
    }

    public function status(object $session): array
    {
        $order = DB::table('orders')->where('checkout_session_id', $session->id)->first();
        $p = DB::table('payments')->where('checkout_session_id', $session->id)->first();

        return ['id' => $session->id, 'status' => $session->status, 'expires_at' => CarbonImmutable::parse($session->expires_at)->toIso8601String(), 'quote_id' => $session->quote_id, 'order_id' => $order?->id, 'order_number' => $order?->order_number, 'payment_status' => $p?->status, 'failure_code' => $session->failure_code, 'mode' => 'sandbox'];
    }

    public function cancel(string $id, string $status = 'cancelled', ?int $actor = null): void
    {
        DB::transaction(function () use ($id, $status, $actor) {
            $s = DB::table('checkout_sessions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if (in_array($s->status, ['cancelled', 'expired', 'failed'], true)) {
                return;
            }abort_unless(in_array($s->status, ['quoted', 'payment_pending'], true), 409, 'A paid order requires a refund, not cancellation.');
            DB::table('checkout_sessions')->where('id', $id)->update(['status' => $status, 'updated_at' => now()]);
            DB::table('coupon_reservations')->where('checkout_session_id', $id)->where('status', 'reserved')->update(['status' => 'released', 'updated_at' => now()]);
            $order = DB::table('orders')->where('checkout_session_id', $id)->first();
            DB::table('orders')->where('id', $order->id)->update(['status' => 'cancelled', 'payment_status' => $status === 'failed' ? 'failed' : 'pending', 'updated_at' => now()]);
            DB::table('payments')->where('checkout_session_id', $id)->whereNotIn('status', ['succeeded', 'partially_refunded', 'refunded'])->update(['status' => $status === 'failed' ? 'failed' : 'pending', 'failure_code' => $status, 'updated_at' => now()]);
            $this->history($order->id, $order->status, 'cancelled', $status, $actor);
            Audit::record('checkout.'.$status, 'checkout:'.$id);
        });
    }
}
