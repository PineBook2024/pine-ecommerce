<?php

namespace App\Modules\Checkout\Services;

use App\Modules\Cart\Services\CartService;
use App\Modules\Checkout\Contracts\ShippingQuoteInterface;
use App\Modules\Checkout\Contracts\TaxQuoteInterface;
use App\Modules\Commissions\Services\CommissionService;
use App\Modules\DigitalDelivery\Services\FileVersionService;
use App\Modules\Pricing\Services\PriceResolver;
use App\Modules\PrintOnDemand\Services\PodService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\PersonalAccessToken;

class QuoteService
{
    public function input(Request $r): array
    {
        $d = $r->validate(['cart_id' => 'sometimes|integer|min:1', 'currency' => 'required|in:USD,CAD', 'market' => 'sometimes|in:US,CA', 'country' => 'sometimes|in:US,CA', 'channel' => 'required|in:web,native', 'coupon' => 'nullable|string|max:50', 'address' => 'nullable|array:recipient,line1,line2,city,region,postal_code,country', 'address.recipient' => 'required_with:address|string|max:120', 'address.line1' => 'required_with:address|string|max:200', 'address.line2' => 'nullable|string|max:200', 'address.city' => 'required_with:address|string|max:100', 'address.region' => 'required_with:address|string|max:100', 'address.postal_code' => 'required_with:address|string|max:20', 'address.country' => 'required_with:address|in:US,CA', 'billing_location' => 'nullable|array:country,region,postal_code', 'billing_location.country' => 'required_with:billing_location|in:US,CA', 'billing_location.region' => 'required_with:billing_location|string|max:100', 'billing_location.postal_code' => 'required_with:billing_location|string|max:20']);
        $d['market'] = $d['market'] ?? $d['country'] ?? 'US';
        unset($d['country']);
        $u = app(CartService::class)->user($r);
        if ($u?->currentAccessToken() instanceof PersonalAccessToken && $u->currentAccessToken()->name === 'native') {
            $d['channel'] = 'native';
        }

        return $d;
    }

    public function calculate(object $cart, array $input, ?int $user): array
    {
        $settings = DB::table('commerce_settings')->find(1);
        abort_unless($settings->checkout_enabled, 503, 'Checkout is paused.');
        $items = DB::table('cart_items')->where('cart_id', $cart->id)->orderBy('sku_id')->get();
        abort_if($items->isEmpty() || $items->count() > $settings->max_items, 422, 'Cart is empty or exceeds the checkout line limit.');
        $lines = [];
        $subtotal = 0;
        $discounts = 0;
        $taxes = 0;
        $shipping = 0;
        $couponUsed = false;
        $promotions = [];
        $nativeBlocked = false;
        $podBlocked = false;
        $location = $input['address'] ?? $input['billing_location'] ?? null;
        abort_unless($location && $location['country'] === $cart->market, 422, 'Provide a billing location or shipping address matching the market.');
        foreach ($items as $item) {
            $price = app(PriceResolver::class)->resolve($item->sku_id, $cart->currency, $cart->market, $input['coupon'] ?? null, $user);
            abort_unless($price['available_for_currency'], 422, 'A line has no authorized currency price.');
            $sku = DB::table('skus')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('books', 'books.id', '=', 'seller_listings.book_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')->where('skus.id', $item->sku_id)->first(['skus.*', 'seller_listings.seller_id', 'books.title', 'sellers.display_name as seller']);
            $physical = $sku->fulfillment_method === 'pod';
            if (! $physical) {
                abort_unless($item->quantity === 1, 422, 'Digital quantity must be one.');
                $nativeBlocked = $nativeBlocked || $input['channel'] === 'native';
            }if ($physical) {
                abort_unless(isset($input['address']), 422, 'Print editions require a shipping address.');
            }
            $base = Money::minor($price['base_price']) * $item->quantity;
            $net = Money::minor($price['effective_price']) * $item->quantity;
            $tax = app(TaxQuoteInterface::class)->tax($net, $cart->currency, $cart->market);
            $ship = $physical ? app(ShippingQuoteInterface::class)->shipping($item->quantity, $cart->currency, $cart->market) : ['minor' => 0, 'reference' => 'not-applicable', 'provisional' => false];
            $podQuote = $physical ? app(PodService::class)->quote($sku->id, $item->quantity, $input['address'], $cart->currency) : null;
            $podBlocked = $podBlocked || (($podQuote['mode'] ?? '') === 'blocked');
            if (($podQuote['mode'] ?? '') === 'mock') {
                $ship = ['minor' => $podQuote['shipping_minor'], 'reference' => $podQuote['reference'], 'provisional' => true];
            }
            $subtotal += $base;
            $discounts += $base - $net;
            $taxes += $tax['minor'];
            $shipping += $ship['minor'];
            $couponUsed = $couponUsed || $price['coupon_eligible'] === true;
            $promotions = [...$promotions, ...$price['applicable_promotion_ids']];
            $lines[] = ['sku_id' => $sku->id, 'book_id' => $price['book_id'], 'edition_id' => $sku->edition_id, 'seller_id' => $sku->seller_id, 'seller' => $sku->seller, 'title' => $sku->title, 'format' => $price['format'], 'fulfillment_method' => $sku->fulfillment_method, 'quantity' => $item->quantity, 'base_unit_price' => $price['base_price'], 'effective_unit_price' => $price['effective_price'], 'unit_price' => $price['base_price'], 'discounts' => Money::decimal($base - $net), 'taxes' => Money::decimal($tax['minor']), 'shipping' => Money::decimal($ship['minor']), 'item_total' => Money::decimal($net + $tax['minor'] + $ship['minor']), 'price_version' => (string) $price['price_version'], 'promotion_ids' => $price['applicable_promotion_ids'], 'tax_reference' => $tax['reference'], 'shipping_reference' => $ship['reference']];
            $lineIndex = array_key_last($lines);
            // Pin delivery facts separately from immutable financial amounts.
            $lines[$lineIndex]['file_version_id'] = $physical ? null : app(FileVersionService::class)->current($sku->id)?->id;
            $lines[$lineIndex]['pod_quote'] = $podQuote;
            $lines[$lineIndex]['finance'] = app(CommissionService::class)->snapshot($lines[$lineIndex], $cart->currency);
        }
        if (! empty($input['coupon'])) {
            abort_unless($couponUsed, 422, 'Coupon is invalid, expired, exhausted or ineligible.');
        }
        $total = $subtotal - $discounts + $taxes + $shipping;
        abort_if($total > Money::minor((string) $settings->max_total), 422, 'Order exceeds the configured checkout threshold.');
        $requirements = $nativeBlocked ? ['native_digital_purchase_blocked'] : ($user ? [] : ['sign_in_before_payment']);
        if ($podBlocked) {
            $requirements[] = 'Print fulfillment is blocked until an approved POD provider is configured. Sandbox checkout does not create a physical shipment.';
        }

        return ['currency' => $cart->currency, 'market' => $cart->market, 'channel' => $input['channel'], 'cart_id' => $cart->id, 'cart_version' => $cart->version, 'items' => $lines, 'subtotal' => Money::decimal($subtotal), 'discounts' => Money::decimal($discounts), 'taxes' => Money::decimal($taxes), 'shipping' => Money::decimal($shipping), 'total' => Money::decimal($total), 'coupon' => isset($input['coupon']) ? strtoupper(trim($input['coupon'])) : null, 'promotion_ids' => array_values(array_unique($promotions)), 'address' => $input['address'] ?? null, 'billing_location' => $input['billing_location'] ?? null, 'unavailable_items' => [], 'policy_requirements' => $requirements, 'payment_channels_allowed' => $nativeBlocked ? [] : ['stripe_sandbox_hosted'], 'provisional' => true, 'mode' => 'sandbox', 'settings_version' => $settings->version];
    }

    public function fingerprint(array $snapshot): string
    {
        return hash('sha256', json_encode($snapshot, JSON_THROW_ON_ERROR));
    }

    public function present(array $snapshot): array
    {
        foreach ($snapshot['items'] as &$line) {
            unset($line['pod_quote'], $line['file_version_id'], $line['finance']);
        }
        unset($line);

        return $snapshot;
    }

    public function create(Request $r, array $input): array
    {
        return DB::transaction(function () use ($r, $input) {
            $cart = app(CartService::class)->current($r, $input['currency'], $input['market']);
            abort_if(isset($input['cart_id']) && $cart->id !== (int) $input['cart_id'], 404);
            $snapshot = $this->calculate($cart, $input, app(CartService::class)->user($r)?->id);
            $id = (string) Str::uuid();
            $expires = now()->addSeconds(DB::table('commerce_settings')->value('quote_ttl_seconds'));
            DB::table('checkout_quotes')->insert(['id' => $id, 'cart_id' => $cart->id, 'user_id' => app(CartService::class)->user($r)?->id, 'cart_version' => $cart->version, 'currency' => $cart->currency, 'market' => $cart->market, 'channel' => $input['channel'], 'snapshot' => Crypt::encryptString(json_encode($snapshot)), 'fingerprint' => $this->fingerprint($snapshot), 'priced_at' => now(), 'expires_at' => $expires]);
            foreach ($snapshot['items'] as $line) {
                DB::table('checkout_quote_items')->insert(['quote_id' => $id, 'sku_id' => $line['sku_id'], 'seller_id' => $line['seller_id'], 'quantity' => $line['quantity'], 'base_unit_price' => $line['base_unit_price'], 'effective_unit_price' => $line['effective_unit_price'], 'discount_amount' => $line['discounts'], 'tax_amount' => $line['taxes'], 'shipping_amount' => $line['shipping'], 'line_total' => $line['item_total'], 'price_version' => $line['price_version']]);
            }
            app(PodService::class)->persistQuotes($id, $snapshot);
            Audit::record('checkout.quoted', 'quote:'.$id, ['currency' => $cart->currency, 'total' => $snapshot['total']]);

            return [...$snapshot, 'quote_id' => $id, 'priced_at' => now()->toIso8601String(), 'expires_at' => $expires->toIso8601String()];
        });
    }

    public function owned(Request $r, string $id, bool $lock = false): object
    {
        $q = DB::table('checkout_quotes')->where('id', $id);
        if ($lock) {
            $q->lockForUpdate();
        }$quote = $q->first() ?? abort(404);
        $u = app(CartService::class)->user($r);
        if ($quote->user_id) {
            abort_unless($u?->id === $quote->user_id, 404);
        } else {
            $cart = DB::table('carts')->find($quote->cart_id);
            abort_unless(hash_equals($cart->guest_token_hash ?? '', hash('sha256', $r->header('X-Guest-Cart', ''))), 404);
        }

        return $quote;
    }

    public function snapshot(object $quote): array
    {
        return json_decode(Crypt::decryptString($quote->snapshot), true, 512, JSON_THROW_ON_ERROR);
    }

    public function revalidate(object $quote): array
    {
        abort_if(now()->gte($quote->expires_at), 410, 'Quote expired. Request and confirm a new quote.');
        $old = $this->snapshot($quote);
        $cart = DB::table('carts')->where('id', $quote->cart_id)->lockForUpdate()->first();
        abort_unless($cart->version === $quote->cart_version, 409, 'Cart changed. Requote and confirm.');
        $new = $this->calculate($cart, $old, $quote->user_id);
        abort_unless(hash_equals($quote->fingerprint, $this->fingerprint($new)), 409, 'Price, policy or availability changed. Requote and confirm.');

        return $old;
    }
}
