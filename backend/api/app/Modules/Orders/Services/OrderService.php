<?php

namespace App\Modules\Orders\Services;

use App\Shared\Money;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class OrderService
{
    public function detail(int $id, ?int $customer = null, ?int $seller = null): array
    {
        $q = DB::table('orders')->where('id', $id);
        if ($customer !== null) {
            $q->where('customer_id', $customer);
        }$o = $q->first() ?? abort(404);
        $items = DB::table('order_items')->where('order_id', $id)->when($seller !== null, fn ($q) => $q->where('seller_id', $seller))->get();
        if ($seller !== null) {
            abort_if($items->isEmpty(), 404);
        }
        $rows = $items->map(function ($i) {
            $s = json_decode($i->snapshot, true);

            return ['id' => $i->id, 'sku_id' => $i->sku_id, 'seller_id' => $i->seller_id, 'edition_id' => $i->edition_id, 'book_id' => $s['book_id'] ?? null, 'title' => $s['title'], 'seller' => $s['seller'] ?? null, 'format' => $s['format'], 'fulfillment_method' => $s['fulfillment_method'], 'quantity' => $i->quantity, 'unit_price' => Money::decimal(Money::minor((string) $i->unit_price)), 'discounts' => Money::decimal(Money::minor((string) $i->discounts)), 'taxes' => Money::decimal(Money::minor((string) $i->taxes)), 'shipping' => $s['shipping'] ?? '0.00', 'item_total' => Money::decimal(Money::minor((string) $i->item_total)), 'refunded_amount' => Money::decimal(Money::minor((string) $i->refunded_amount)), 'status' => $i->fulfillment_status];
        })->all();
        $out = ['id' => $o->id, 'checkout_session_id' => $o->checkout_session_id, 'order_number' => $o->order_number, 'currency' => $o->currency, 'status' => $o->status, 'payment_status' => $o->payment_status, 'placed_at' => $o->placed_at ?? $o->created_at, 'items' => $rows];
        if ($seller !== null) {
            return [...$out, 'seller_total' => Money::decimal(array_sum(array_map(fn ($i) => Money::minor($i['item_total']), $rows))), 'privacy_notice' => 'Customer addresses and other sellers lines are withheld until a fulfillment policy is approved.'];
        }
        $addresses = DB::table('order_addresses')->where('order_id', $id)->get()->map(function ($a) {
            $v = json_decode($a->snapshot, true);

            return ['type' => $a->type, 'address' => isset($v['encrypted']) ? json_decode(Crypt::decryptString($v['encrypted']), true) : $v];
        });

        return [...$out, 'subtotal' => Money::decimal(Money::minor((string) $o->subtotal)), 'taxes' => Money::decimal(Money::minor((string) $o->taxes)), 'discounts' => Money::decimal(Money::minor((string) $o->discounts)), 'shipping' => Money::decimal(Money::minor((string) $o->shipping)), 'total' => Money::decimal(Money::minor((string) $o->total)), 'addresses' => $addresses, 'refunds' => DB::table('refunds')->where('order_id', $id)->get(['id', 'amount', 'currency', 'status', 'reason', 'version', 'created_at', 'failure_code']), 'history' => DB::table('order_status_history')->where('order_id', $id)->orderBy('id')->get(['old_status', 'new_status', 'reason', 'created_at']), 'allowed_actions' => in_array($o->payment_status, ['succeeded', 'partially_refunded'], true) ? ['refund_request'] : []];
    }
}
