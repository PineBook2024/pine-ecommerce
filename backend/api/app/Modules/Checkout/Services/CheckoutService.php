<?php

namespace App\Modules\Checkout\Services;

use App\Models\User;
use App\Modules\Ledger\Services\LedgerService;
use App\Notifications\MarketplaceNotification;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CheckoutService
{
    public function __construct(private LedgerService $ledger) {}

    public function sandboxOnly(): void
    {
        abort_unless(app()->environment(['local', 'testing']) && config('marketplace.sandbox_checkout'), 503);
    }

    public function quote(int $userId, array $input): array
    {
        $currency = $input['currency'];
        $territory = $input['country'];
        $cart = DB::table('carts')->where('user_id', $userId)->where('currency', $currency)->first();
        abort_unless($cart, 422, 'Your cart is empty.');
        $items = DB::table('cart_items')->where('cart_id', $cart->id)->orderBy('id')->get();
        abort_if($items->isEmpty(), 422, 'Your cart is empty.');
        $lines = [];
        $subtotal = 0;
        $physical = 0;
        foreach ($items as $item) {
            $sku = DB::table('skus')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('books', 'books.id', '=', 'seller_listings.book_id')->join('editions', 'editions.id', '=', 'skus.edition_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')
                ->where('skus.id', $item->sku_id)->where('skus.active', true)->whereNotIn('seller_listings.status', ['suspended', 'archived'])->where(fn ($q) => $q->whereNotNull('seller_listings.active_revision_id')->orWhere('seller_listings.status', 'approved'))->where('sellers.status', 'approved')->where('books.status', 'published')->whereIn('editions.status', ['published', 'approved'])
                ->select('skus.*', 'seller_listings.seller_id', 'books.title', 'editions.edition_format', 'sellers.display_name')->first();
            abort_unless($sku, 422, 'A cart item is no longer available.');
            abort_unless(DB::table('rights_grants')->where('seller_listing_id', $sku->listing_id)->where('edition_id', $sku->edition_id)->where('territory', $territory)->where('format_right', $sku->edition_format)->where('status', 'accepted')->whereDate('valid_from', '<=', today())->where(fn ($q) => $q->whereNull('valid_until')->orWhereDate('valid_until', '>=', today()))->exists(), 422, 'This edition is unavailable in the selected territory.');
            abort_if(($input['channel'] ?? 'web') === 'native' && $sku->fulfillment_method === 'digital', 422, 'Digital purchases are not available in the mobile app.');
            $price = DB::table('edition_prices')->where('sku_id', $sku->id)->where('currency', $currency)->where('active', true)->first();
            abort_unless($price, 422, 'A price is not available in this currency.');
            $unit = Money::minor((string) $price->amount);
            $gross = $unit * $item->quantity;
            $commission = DB::table('commission_rules')->where('effective_from', '<=', now())->where(fn ($q) => $q->whereNull('seller_id')->orWhere('seller_id', $sku->seller_id))->where(fn ($q) => $q->whereNull('format')->orWhere('format', $sku->edition_format))->orderByRaw('CASE WHEN seller_id IS NULL THEN 1 ELSE 0 END')->orderByRaw('CASE WHEN format IS NULL THEN 1 ELSE 0 END')->orderByDesc('effective_from')->orderByDesc('id')->value('rate_bps') ?? config('marketplace.commission_bps');
            abort_unless($commission >= 0 && $commission <= 10000 && config('marketplace.sandbox_shipping_minor') >= 0 && config('marketplace.sandbox_tax_bps') >= 0, 503);
            $lines[] = ['sku_id' => $sku->id, 'edition_id' => $sku->edition_id, 'seller_id' => $sku->seller_id, 'title' => $sku->title, 'seller' => $sku->display_name, 'format' => $sku->edition_format, 'fulfillment_method' => $sku->fulfillment_method, 'quantity' => $item->quantity, 'unit_price' => Money::decimal($unit), 'gross_minor' => $gross, 'commission_bps' => (int) $commission];
            $subtotal += $gross;
            $physical += ($sku->fulfillment_method === 'pod' ? $item->quantity : 0);
        }
        $discount = 0;
        $couponId = null;
        if (! empty($input['coupon'])) {
            $coupon = DB::table('coupons')->where('code', strtoupper($input['coupon']))->where('currency', $currency)->where('active', true)->where('expires_at', '>', now())->first();
            abort_unless($coupon && $coupon->redeemed < $coupon->max_redemptions, 422, 'Coupon is invalid or exhausted.');
            abort_if(DB::table('coupon_redemptions')->where('coupon_id', $coupon->id)->where('user_id', $userId)->exists(), 422, 'Coupon has already been used.');
            $discount = min($subtotal, Money::minor((string) $coupon->amount));
            $couponId = $coupon->id;
        }
        $remaining = $discount;
        $tax = 0;
        foreach ($lines as &$line) {
            $allocation = min($remaining, $line['gross_minor']);
            $remaining -= $allocation;
            $net = $line['gross_minor'] - $allocation;
            $itemTax = intdiv($net * config('marketplace.sandbox_tax_bps') + 5000, 10000);
            $tax += $itemTax;
            $line['discounts'] = Money::decimal($allocation);
            $line['taxes'] = Money::decimal($itemTax);
            $line['item_total'] = Money::decimal($net + $itemTax);
            unset($line['gross_minor']);
        }
        unset($line);
        $shipping = $physical * config('marketplace.sandbox_shipping_minor');

        return ['currency' => $currency, 'country' => $territory, 'items' => $lines, 'subtotal' => Money::decimal($subtotal), 'discounts' => Money::decimal($discount), 'taxes' => Money::decimal($tax), 'shipping' => Money::decimal($shipping), 'total' => Money::decimal($subtotal - $discount + $tax + $shipping), 'coupon_id' => $couponId, 'address' => $input['address'] ?? null, 'mode' => 'sandbox', 'notice' => 'Development calculation. No funds are charged. Tax/shipping/commission policies require approval.'];
    }

    public function session(int $userId, array $input, string $key): object
    {
        $this->sandboxOnly();

        return DB::transaction(function () use ($userId, $input, $key) {
            DB::table('users')->where('id', $userId)->lockForUpdate()->first();
            $hash = hash('sha256', json_encode($input, JSON_THROW_ON_ERROR));
            $existing = DB::table('checkout_sessions')->where('user_id', $userId)->where('idempotency_key', $key)->first();
            if ($existing) {
                abort_unless(hash_equals($existing->request_hash, $hash), 409, 'Idempotency key was used with different input.');

                return $existing;
            }
            $snapshot = $this->quote($userId, $input);
            abort_if(collect($snapshot['items'])->contains('fulfillment_method', 'pod') && empty($input['address']), 422, 'A shipping address is required.');
            $id = (string) Str::uuid();
            DB::table('checkout_sessions')->insert(['id' => $id, 'user_id' => $userId, 'currency' => $input['currency'], 'totals_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR), 'status' => 'pending', 'provider_reference' => 'sandbox:'.$id, 'idempotency_key' => $key, 'request_hash' => $hash, 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('checkout.created', 'checkout:'.$id, ['mode' => 'sandbox']);

            return DB::table('checkout_sessions')->where('id', $id)->first();
        });
    }

    public function settle(string $sessionId, string $eventId, ?int $userId = null): object
    {
        $this->sandboxOnly();

        return DB::transaction(function () use ($sessionId, $eventId, $userId) {
            $session = DB::table('checkout_sessions')->where('id', $sessionId)->lockForUpdate()->first() ?? abort(404);
            if ($userId !== null) {
                abort_unless($session->user_id === $userId, 404);
            }
            if ($order = DB::table('orders')->where('checkout_session_id', $sessionId)->first()) {
                return $order;
            }
            abort_unless($session->status === 'pending' && now()->diffInMinutes($session->created_at, true) < 30, 409, 'Checkout expired. Create a new checkout.');
            abort_if(DB::table('payment_events')->where('provider', 'sandbox')->where('event_id', $eventId)->exists(), 409, 'Event was used by a different checkout.');
            $snapshot = json_decode($session->totals_snapshot, true, 512, JSON_THROW_ON_ERROR);
            // Publication, seller and rights status can change after quoting.
            foreach ($snapshot['items'] as $line) {
                $sku = DB::table('skus')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')->where('skus.id', $line['sku_id'])->where('skus.active', true)->whereNotIn('seller_listings.status', ['suspended', 'archived'])->where(fn ($q) => $q->whereNotNull('seller_listings.active_revision_id')->orWhere('seller_listings.status', 'approved'))->where('sellers.status', 'approved')->select('skus.*')->first();
                abort_unless($sku, 409, 'A checkout item is no longer approved.');
                abort_unless(DB::table('rights_grants')->where('seller_listing_id', $sku->listing_id)->where('edition_id', $sku->edition_id)->where('territory', $snapshot['country'])->whereDate('valid_from', '<=', today())->where(fn ($q) => $q->whereNull('valid_until')->orWhereDate('valid_until', '>=', today()))->exists(), 409, 'Rights authorization changed.');
            }
            if ($snapshot['coupon_id']) {
                $coupon = DB::table('coupons')->where('id', $snapshot['coupon_id'])->lockForUpdate()->first();
                abort_unless($coupon && $coupon->active && $coupon->redeemed < $coupon->max_redemptions && now()->lt($coupon->expires_at), 409, 'Coupon is no longer valid.');
                abort_if(DB::table('coupon_redemptions')->where('coupon_id', $coupon->id)->where('user_id', $session->user_id)->exists(), 409, 'Coupon already redeemed.');
            }
            DB::table('payment_events')->insert(['provider' => 'sandbox', 'event_id' => $eventId, 'event_type' => 'payment.succeeded', 'signature_verification' => true, 'processed_at' => now()]);
            $orderId = DB::table('orders')->insertGetId(['order_number' => 'BM-'.strtoupper(Str::random(12)), 'checkout_session_id' => $sessionId, 'customer_id' => $session->user_id, 'currency' => $session->currency, ...array_intersect_key($snapshot, array_flip(['subtotal', 'taxes', 'shipping', 'discounts', 'total'])), 'status' => 'paid', 'payment_status' => 'paid', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('payments')->insert(['order_id' => $orderId, 'provider' => 'sandbox', 'payment_external_id' => 'sandbox:'.$sessionId, 'amount' => $snapshot['total'], 'currency' => $session->currency, 'status' => 'paid', 'created_at' => now(), 'updated_at' => now()]);
            foreach ($snapshot['items'] as $line) {
                $itemId = DB::table('order_items')->insertGetId(['order_id' => $orderId, 'seller_id' => $line['seller_id'], 'sku_id' => $line['sku_id'], 'edition_id' => $line['edition_id'], 'snapshot' => json_encode($line, JSON_THROW_ON_ERROR), 'quantity' => $line['quantity'], 'unit_price' => $line['unit_price'], 'taxes' => $line['taxes'], 'discounts' => $line['discounts'], 'item_total' => $line['item_total'], 'fulfillment_status' => $line['fulfillment_method'] === 'digital' ? 'delivered' : 'blocked', 'created_at' => now(), 'updated_at' => now()]);
                $net = Money::minor($line['unit_price']) * $line['quantity'] - Money::minor($line['discounts']);
                $fee = intdiv($net * $line['commission_bps'] + 5000, 10000);
                $tax = Money::minor($line['taxes']);
                $ledgerLines = [['type' => 'cash', 'debit' => $net + $tax, 'credit' => 0], ['type' => 'seller_payable', 'seller_id' => $line['seller_id'], 'debit' => 0, 'credit' => $net - $fee], ['type' => 'commission', 'debit' => 0, 'credit' => $fee], ['type' => 'tax_liability', 'debit' => 0, 'credit' => $tax]];
                $ledgerLines = array_values(array_filter($ledgerLines, fn ($l) => $l['debit'] + $l['credit'] > 0));
                if (count($ledgerLines) > 1) {
                    $this->ledger->post('sale:item:'.$itemId, $session->currency, $ledgerLines);
                }
                if ($line['fulfillment_method'] === 'digital') {
                    DB::table('digital_entitlements')->insert(['customer_id' => $session->user_id, 'order_item_id' => $itemId, 'edition_id' => $line['edition_id'], 'status' => 'active', 'granted_at' => now()]);
                } else {
                    DB::table('pod_orders')->insert(['order_item_id' => $itemId, 'idempotency_key' => 'pod:item:'.$itemId, 'status' => 'blocked', 'exception' => 'No approved production POD integration configured.', 'created_at' => now(), 'updated_at' => now()]);
                }
            }
            $shipping = Money::minor($snapshot['shipping']);
            if ($shipping > 0) {
                $this->ledger->post('sale:shipping:'.$orderId, $session->currency, [['type' => 'cash', 'debit' => $shipping, 'credit' => 0], ['type' => 'shipping_liability', 'debit' => 0, 'credit' => $shipping]]);
            }
            if ($snapshot['address']) {
                DB::table('order_addresses')->insert(['order_id' => $orderId, 'type' => 'shipping', 'snapshot' => json_encode($snapshot['address'], JSON_THROW_ON_ERROR)]);
            }
            if ($snapshot['coupon_id']) {
                DB::table('coupon_redemptions')->insert(['coupon_id' => $snapshot['coupon_id'], 'order_id' => $orderId, 'user_id' => $session->user_id]);
                DB::table('coupons')->where('id', $snapshot['coupon_id'])->increment('redeemed');
            }
            DB::table('order_status_history')->insert(['order_id' => $orderId, 'new_status' => 'paid', 'actor_id' => $userId, 'created_at' => now()]);
            DB::table('checkout_sessions')->where('id', $sessionId)->update(['status' => 'completed', 'updated_at' => now()]);
            User::find($session->user_id)?->notify(new MarketplaceNotification('Your order is ready', 'Your sandbox order has been recorded.', '/account/orders/'.$orderId));
            Audit::record('payment.sandbox_settled', 'order:'.$orderId);

            return DB::table('orders')->where('id', $orderId)->first();
        });
    }
}
