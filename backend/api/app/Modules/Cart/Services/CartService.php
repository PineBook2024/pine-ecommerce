<?php

namespace App\Modules\Cart\Services;

use App\Models\User;
use App\Modules\Pricing\Services\PriceResolver;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class CartService
{
    public function user(Request $r): ?User
    {
        $u = $r->user('sanctum');
        if ($u) {
            abort_unless($u->status === 'active', 403);
            Auth::shouldUse('sanctum');
        }

        return $u;
    }

    public function current(Request $r, string $currency = 'USD', string $market = 'US'): object
    {
        $u = $this->user($r);
        $token = $r->header('X-Guest-Cart');
        if ($u) {
            DB::table('users')->where('id', $u->id)->lockForUpdate()->first();
            $cart = DB::table('carts')->where('user_id', $u->id)->where('currency', $currency)->lockForUpdate()->first();
        } else {
            if ($token) {
                abort_unless(preg_match('/^[a-f0-9]{64}$/D', $token), 404);
            }$cart = $token ? DB::table('carts')->whereNull('user_id')->where('guest_token_hash', hash('sha256', $token))->lockForUpdate()->first() : null;
            if ($token) {
                abort_unless($cart, 404);
            }
        }
        if (! $cart) {
            $token = $u ? null : bin2hex(random_bytes(32));
            $id = DB::table('carts')->insertGetId(['user_id' => $u?->id, 'guest_token_hash' => $token ? hash('sha256', $token) : null, 'currency' => $currency, 'market' => $market, 'status' => 'active', 'expires_at' => $u ? null : now()->addDays(7), 'created_at' => now(), 'updated_at' => now()]);
            $cart = DB::table('carts')->find($id);
            if ($token) {
                $r->attributes->set('new_guest_token', $token);
            }
        }
        abort_if($cart->expires_at && now()->gte($cart->expires_at), 410, 'Guest cart expired. Start a new cart.');
        if ($cart->status === 'checked_out' && ! DB::table('cart_items')->where('cart_id', $cart->id)->exists()) {
            DB::table('carts')->where('id', $cart->id)->update(['status' => 'active']);
            $cart->status = 'active';
        }
        if (! $u && $cart->currency !== $currency && ! DB::table('cart_items')->where('cart_id', $cart->id)->exists()) {
            DB::table('carts')->where('id', $cart->id)->update(['currency' => $currency, 'version' => $cart->version + 1]);
            $cart->currency = $currency;
            $cart->version++;
        }
        abort_unless($cart->currency === $currency, 409, 'Currency differs from this cart. Use a separate currency cart.');
        if ($cart->market !== $market) {
            abort_if(DB::table('cart_items')->where('cart_id', $cart->id)->exists(), 409, 'Clear this cart before changing its market.');
            DB::table('carts')->where('id', $cart->id)->update(['market' => $market, 'version' => $cart->version + 1]);
            $cart->market = $market;
            $cart->version++;
        }

        return $cart;
    }

    public function writable(object $cart): void
    {
        abort_if(DB::table('checkout_sessions')->where('cart_id', $cart->id)->where('status', 'payment_pending')->exists(), 409, 'Cancel the pending payment session before changing this cart.');
    }

    public function view(object $cart, ?int $customer = null): array
    {
        $items = [];
        $subtotal = 0;
        foreach (DB::table('cart_items')->where('cart_id', $cart->id)->orderBy('id')->get() as $item) {
            $meta = DB::table('skus')->join('editions', 'editions.id', '=', 'skus.edition_id')->join('books', 'books.id', '=', 'editions.book_id')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')->where('skus.id', $item->sku_id)->first(['books.title', 'books.slug', 'editions.edition_format', 'skus.fulfillment_method', 'sellers.display_name as seller', 'sellers.id as seller_id']);
            try {
                $price = app(PriceResolver::class)->resolve($item->sku_id, $cart->currency, $cart->market, null, $customer);
                $available = $price['available_for_currency'];
            } catch (HttpExceptionInterface $e) {
                if ($e->getStatusCode() !== 404) {
                    throw $e;
                }$price = null;
                $available = false;
            }
            $total = $available ? Money::decimal(Money::minor($price['effective_price']) * $item->quantity) : null;
            if ($total !== null) {
                $subtotal += Money::minor($total);
            }
            $items[] = [...(array) $meta, 'id' => $item->id, 'sku_id' => $item->sku_id, 'quantity' => $item->quantity, 'available' => $available, 'unit_price' => $price['effective_price'] ?? null, 'line_total' => $total, 'price_version' => $price['price_version'] ?? null, 'cover_url' => null];
        }

        return ['id' => $cart->id, 'currency' => $cart->currency, 'market' => $cart->market, 'status' => $cart->status, 'version' => $cart->version, 'items' => $items, 'subtotal' => Money::decimal($subtotal), 'display_only' => true];
    }

    public function save(Request $r, ?int $itemId = null): array
    {
        $d = $r->validate(['currency' => 'required|in:USD,CAD', 'market' => 'sometimes|in:US,CA', 'sku_id' => $itemId ? 'sometimes|integer' : 'required|integer', 'quantity' => $r->isMethod('DELETE') ? 'sometimes|integer' : 'required|integer|min:1|max:20', 'version' => 'sometimes|integer|min:1']);

        return DB::transaction(function () use ($r, $d, $itemId) {
            $cart = $this->current($r, $d['currency'], $d['market'] ?? 'US');
            $this->writable($cart);
            if (isset($d['version'])) {
                abort_unless($cart->version === (int) $d['version'], 409, 'Cart changed. Refresh.');
            }
            $item = $itemId ? DB::table('cart_items')->where('cart_id', $cart->id)->where('id', $itemId)->first() ?? abort(404) : null;
            if ($r->isMethod('DELETE')) {
                DB::table('cart_items')->where('id', $itemId)->delete();
            } else {
                $skuId = $item?->sku_id ?? $d['sku_id'];
                $p = app(PriceResolver::class)->resolve($skuId, $cart->currency, $cart->market);
                abort_unless($p['available_for_currency'], 422, 'No approved price in this currency.');
                $method = DB::table('skus')->where('id', $skuId)->value('fulfillment_method');
                abort_if($method === 'digital' && $d['quantity'] !== 1, 422, 'Digital quantity must be one.');
                abort_if(! $item && ! DB::table('cart_items')->where('cart_id', $cart->id)->where('sku_id', $skuId)->exists() && DB::table('cart_items')->where('cart_id', $cart->id)->count() >= 50, 422, 'Cart has reached its line limit.');
                $old = DB::table('cart_items')->where('cart_id', $cart->id)->where('sku_id', $skuId)->first();
                if ($old && $old->quantity === $d['quantity']) {
                    return $this->view($cart, $this->user($r)?->id);
                }DB::table('cart_items')->updateOrInsert(['cart_id' => $cart->id, 'sku_id' => $skuId], ['quantity' => $d['quantity'], 'created_at' => now(), 'updated_at' => now()]);
            }
            DB::table('carts')->where('id', $cart->id)->update(['version' => $cart->version + 1, 'updated_at' => now()]);
            $cart->version++;
            Audit::record('cart.updated', 'cart:'.$cart->id, ['version' => $cart->version]);

            return $this->view($cart, $this->user($r)?->id);
        });
    }

    public function merge(Request $r): array
    {
        $u = $this->user($r);
        abort_unless($u, 401);
        $d = $r->validate(['guest_token' => 'required|string|size:64', 'currency' => 'required|in:USD,CAD', 'market' => 'required|in:US,CA']);

        return DB::transaction(function () use ($r, $u, $d) {
            $target = $this->current($r, $d['currency'], $d['market']);
            $this->writable($target);
            $guest = DB::table('carts')->whereNull('user_id')->where('guest_token_hash', hash('sha256', $d['guest_token']))->lockForUpdate()->first() ?? abort(404);
            abort_unless($guest->currency === $target->currency && $guest->market === $target->market, 409, 'Cart contexts must match.');
            if ($guest->status === 'merged') {
                return $this->view($target, $u->id);
            }abort_if(now()->gte($guest->expires_at), 410);
            foreach (DB::table('cart_items')->where('cart_id', $guest->id)->get() as $line) {
                $old = DB::table('cart_items')->where('cart_id', $target->id)->where('sku_id', $line->sku_id)->value('quantity');
                $quantity = max($old ?? 0, $line->quantity);
                DB::table('cart_items')->updateOrInsert(['cart_id' => $target->id, 'sku_id' => $line->sku_id], ['quantity' => $quantity, 'created_at' => now(), 'updated_at' => now()]);
            }abort_if(DB::table('cart_items')->where('cart_id', $target->id)->count() > 50, 422, 'Merged cart exceeds line limit.');
            DB::table('carts')->where('id', $guest->id)->update(['status' => 'merged']);
            DB::table('carts')->where('id', $target->id)->increment('version');
            $target->version++;
            Audit::record('cart.merged', 'cart:'.$target->id);

            return $this->view($target, $u->id);
        });
    }
}
