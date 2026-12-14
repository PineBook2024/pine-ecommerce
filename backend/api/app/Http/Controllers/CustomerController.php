<?php

namespace App\Http\Controllers;

use App\Modules\Checkout\Services\CheckoutService;
use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

class CustomerController extends Controller
{
    public function __construct(private CheckoutService $checkout) {}

    public function cart(Request $r): array
    {
        $r->validate(['currency' => 'sometimes|in:USD,CAD']);
        $cart = DB::table('carts')->where('user_id', $r->user()->id)->where('currency', $r->query('currency', 'USD'))->first();

        return ['data' => ['currency' => $r->query('currency', 'USD'), 'items' => $cart ? DB::table('cart_items')->join('skus', 'skus.id', '=', 'cart_items.sku_id')->join('editions', 'editions.id', '=', 'skus.edition_id')->join('books', 'books.id', '=', 'editions.book_id')->where('cart_id', $cart->id)->select('cart_items.*', 'books.title', 'editions.edition_format')->get() : []]];
    }

    public function add(Request $r): array
    {
        $data = $r->validate(['sku_id' => 'required|integer|exists:skus,id', 'quantity' => 'required|integer|min:1|max:20', 'currency' => 'required|in:USD,CAD']);

        return DB::transaction(function () use ($r, $data) {
            DB::table('users')->where('id', $r->user()->id)->lockForUpdate()->first();
            DB::table('carts')->insertOrIgnore(['user_id' => $r->user()->id, 'currency' => $data['currency'], 'created_at' => now(), 'updated_at' => now()]);
            $cart = DB::table('carts')->where('user_id', $r->user()->id)->where('currency', $data['currency'])->first();
            $sku = DB::table('skus')->where('id', $data['sku_id'])->where('active', true)->first() ?? abort(422);
            if ($sku->fulfillment_method === 'digital') {
                abort_unless($data['quantity'] === 1, 422, 'Digital editions have quantity one.');
            }
            DB::table('cart_items')->updateOrInsert(['cart_id' => $cart->id, 'sku_id' => $sku->id], ['quantity' => $data['quantity'], 'created_at' => now(), 'updated_at' => now()]);

            return ['data' => ['saved' => true]];
        });
    }

    public function item(Request $r, int $id): array
    {
        $item = DB::table('cart_items')->join('carts', 'carts.id', '=', 'cart_items.cart_id')->where('cart_items.id', $id)->where('carts.user_id', $r->user()->id)->select('cart_items.*')->first() ?? abort(404);
        if ($r->isMethod('DELETE')) {
            DB::table('cart_items')->where('id', $id)->delete();
        } else {
            $r->validate(['quantity' => 'required|integer|min:1|max:20']);
            abort_if(DB::table('skus')->where('id', $item->sku_id)->value('fulfillment_method') === 'digital' && $r->quantity !== 1, 422);
            DB::table('cart_items')->where('id', $id)->update(['quantity' => $r->quantity, 'updated_at' => now()]);
        }

        return ['data' => ['saved' => true]];
    }

    private function quoteInput(Request $r): array
    {
        $data = $r->validate(['currency' => 'required|in:USD,CAD', 'country' => 'required|in:US,CA', 'channel' => 'required|in:web,native', 'coupon' => 'nullable|string|max:50', 'address' => 'nullable|array:recipient,line1,line2,city,region,postal_code,country', 'address.recipient' => 'required_with:address|string|max:120', 'address.line1' => 'required_with:address|string|max:200', 'address.line2' => 'nullable|string|max:200', 'address.city' => 'required_with:address|string|max:100', 'address.region' => 'required_with:address|string|max:100', 'address.postal_code' => 'required_with:address|string|max:20', 'address.country' => 'required_with:address|in:US,CA']);
        if ($r->user()->currentAccessToken() instanceof PersonalAccessToken && $r->user()->currentAccessToken()->name === 'native') {
            $data['channel'] = 'native';
        }

        return $data;
    }

    public function quote(Request $r): array
    {
        return ['data' => $this->checkout->quote($r->user()->id, $this->quoteInput($r))];
    }

    public function session(Request $r): array
    {
        abort_unless($r->user()->hasVerifiedEmail(), 403, 'Verify your email before checkout.');
        $key = $r->header('Idempotency-Key');
        abort_unless(is_string($key) && preg_match('/^[a-zA-Z0-9_-]{16,100}$/D', $key), 422, 'Provide an Idempotency-Key header.');
        $data = $this->quoteInput($r);
        if (isset($data['address'])) {
            abort_unless($data['address']['country'] === $data['country'], 422, 'Address country must match territory.');
        }

        return ['data' => $this->checkout->session($r->user()->id, $data, $key)];
    }

    public function settle(Request $r, string $id): array
    {
        return ['data' => $this->checkout->settle($id, 'manual:'.$id, $r->user()->id)];
    }

    public function orders(Request $r): array
    {
        return ['data' => DB::table('orders')->where('customer_id', $r->user()->id)->latest()->paginate(30)];
    }

    public function order(Request $r, int $id): array
    {
        $order = DB::table('orders')->where('id', $id)->where('customer_id', $r->user()->id)->first() ?? abort(404);
        $order->items = DB::table('order_items')->where('order_id', $id)->get()->map(function ($item) {
            $item->snapshot = json_decode($item->snapshot, true);

            return $item;
        });
        $order->shipments = DB::table('shipments')->whereIn('order_item_id', $order->items->pluck('id'))->get();

        return ['data' => $order];
    }

    public function library(Request $r): array
    {
        return ['data' => DB::table('digital_entitlements')->join('editions', 'editions.id', '=', 'digital_entitlements.edition_id')->join('books', 'books.id', '=', 'editions.book_id')->where('customer_id', $r->user()->id)->select('digital_entitlements.*', 'books.title', 'editions.edition_format')->orderByDesc('digital_entitlements.id')->paginate(30)];
    }

    public function wishlist(Request $r): array
    {
        $wishlist = DB::table('wishlists')->where('user_id', $r->user()->id)->first();
        if ($r->isMethod('POST')) {
            $r->validate(['book_id' => 'required|integer|exists:books,id']);
            if (! $wishlist) {
                $id = DB::table('wishlists')->insertGetId(['user_id' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);
            } else {
                $id = $wishlist->id;
            }
            DB::table('wishlist_items')->insertOrIgnore(['wishlist_id' => $id, 'book_id' => $r->book_id]);

            return ['data' => ['saved' => true]];
        }

        return ['data' => $wishlist ? DB::table('wishlist_items')->join('books', 'books.id', '=', 'wishlist_items.book_id')->where('wishlist_id', $wishlist->id)->get(['books.id', 'title', 'slug']) : []];
    }

    public function removeWishlist(Request $r, int $id): array
    {
        DB::table('wishlist_items')->where('book_id', $id)->whereIn('wishlist_id', DB::table('wishlists')->where('user_id', $r->user()->id)->select('id'))->delete();

        return ['data' => ['removed' => true]];
    }

    public function refundRequest(Request $r, int $id): array
    {
        $r->validate(['reason' => 'required|string|min:10|max:2000']);

        return DB::transaction(function () use ($r, $id) {
            $order = DB::table('orders')->where('id', $id)->where('customer_id', $r->user()->id)->lockForUpdate()->first() ?? abort(404);
            abort_unless($order->payment_status === 'paid', 409);
            $payment = DB::table('payments')->where('order_id', $id)->first() ?? abort(409);
            $key = 'refund:order:'.$id;
            DB::table('refunds')->insertOrIgnore(['order_id' => $id, 'payment_id' => $payment->id, 'reason' => $r->reason, 'amount' => $order->total, 'currency' => $order->currency, 'status' => 'requested', 'idempotency_key' => $key, 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('refund.requested', 'order:'.$id);

            return ['data' => DB::table('refunds')->where('idempotency_key', $key)->first()];
        });
    }

    public function profile(Request $r): array
    {
        if ($r->isMethod('PATCH')) {
            $data = $r->validate(['name' => 'required|string|max:120']);
            $r->user()->update($data);
        }

        return ['data' => $r->user()];
    }

    public function addresses(Request $r): array
    {
        if ($r->isMethod('POST')) {
            $data = $r->validate(['recipient' => 'required|string|max:120', 'country' => 'required|in:US,CA', 'region' => 'required|string|max:100', 'city' => 'required|string|max:100', 'postal_code' => 'required|string|max:20', 'line1' => 'required|string|max:200', 'line2' => 'nullable|string|max:200']);
            $id = DB::table('addresses')->insertGetId([...$data, 'user_id' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);

            return ['data' => DB::table('addresses')->where('id', $id)->first()];
        }

        return ['data' => DB::table('addresses')->where('user_id', $r->user()->id)->get()];
    }

    public function support(Request $r): array
    {
        if ($r->isMethod('POST')) {
            $data = $r->validate(['subject' => 'required|string|max:200', 'body' => 'required|string|max:10000']);

            return DB::transaction(function () use ($r, $data) {
                $id = DB::table('support_tickets')->insertGetId(['user_id' => $r->user()->id, 'subject' => $data['subject'], 'status' => 'open', 'created_at' => now(), 'updated_at' => now()]);
                DB::table('support_messages')->insert(['ticket_id' => $id, 'user_id' => $r->user()->id, 'body' => $data['body'], 'created_at' => now(), 'updated_at' => now()]);

                return ['data' => ['id' => $id, 'status' => 'open']];
            });
        }

        return ['data' => DB::table('support_tickets')->where('user_id', $r->user()->id)->latest()->paginate(30)];
    }

    public function notifications(Request $r): array
    {
        return ['data' => $r->user()->notifications()->paginate(30)];
    }
}
