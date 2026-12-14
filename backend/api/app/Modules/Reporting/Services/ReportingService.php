<?php

namespace App\Modules\Reporting\Services;

use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class ReportingService
{
    public function report(Request $r): array
    {
        $d = $r->validate(['currency' => 'required|in:USD,CAD', 'from' => 'required|date_format:Y-m-d', 'to' => 'required|date_format:Y-m-d|after_or_equal:from', 'page' => 'sometimes|integer|min:1', 'seller_id' => 'sometimes|integer|min:1']);
        abort_if(Carbon::parse($d['from'])->diffInDays($d['to']) > 366, 422, 'Choose a period of at most 366 days.');
        $seller = $r->attributes->get('seller')?->id ?? ($d['seller_id'] ?? null);
        $q = DB::table('order_items as i')->join('orders as o', 'o.id', '=', 'i.order_id')->where('o.currency', $d['currency'])->whereExists(fn ($q) => $q->selectRaw('1')->from('payments as p')->whereColumn('p.order_id', 'o.id')->whereNotNull('p.captured_at'))->whereBetween('o.placed_at', [$d['from'].' 00:00:00', $d['to'].' 23:59:59'])->when($seller, fn ($q) => $q->where('i.seller_id', $seller));
        abort_if((clone $q)->count() > 50000, 422, 'Narrow the report period.');
        $rows = $q->orderBy('i.id')->get(['i.*', 'o.currency', 'o.placed_at', 'o.order_number']);
        $daily = [];
        $dailyOrders = [];
        $books = [];
        $formats = [];
        $sellers = [];
        $totals = ['gross' => 0, 'discounts' => 0, 'taxes' => 0, 'refunds' => 0, 'commission' => 0, 'seller_costs' => 0];
        $orders = [];
        $details = [];
        $calculations = DB::table('commission_calculations')->whereIn('order_item_id', $rows->pluck('id'))->get()->keyBy('order_item_id');
        $costs = DB::table('finance_cost_facts')->whereIn('order_item_id', $rows->pluck('id'))->get()->groupBy('order_item_id');
        foreach ($rows as $i) {
            $snapshot = json_decode($i->snapshot, true);
            $gross = Money::minor((string) $i->item_total);
            $refund = Money::minor((string) $i->refunded_amount);
            $commission = isset($calculations[$i->id]) ? Money::minor((string) $calculations[$i->id]->commission_amount) : 0;
            $cost = ($costs[$i->id] ?? collect())->sum(fn ($c) => $c->payer === 'seller' ? Money::minor((string) $c->amount) : 0);
            $day = substr($i->placed_at, 0, 10);
            $book = (string) ($snapshot['book_id'] ?? $i->edition_id);
            $format = $snapshot['format'];
            $orders[$i->order_id] = true;
            $dailyOrders[$day][$i->order_id] = true;
            foreach (['daily' => $day, 'books' => $book, 'formats' => $format, 'sellers' => (string) $i->seller_id] as $group => $key) {
                $target = &$$group;
                $target[$key] ??= ['key' => $key, 'label' => $group === 'books' ? $snapshot['title'] : $key, 'units' => 0, 'gross_minor' => 0, 'refund_minor' => 0, 'net_retail_minor' => 0];
                $target[$key]['units'] += $i->quantity;
                $target[$key]['gross_minor'] += $gross;
                $target[$key]['refund_minor'] += $refund;
                $target[$key]['net_retail_minor'] += $gross - $refund;
                unset($target);
            }
            $daily[$day]['orders'] = count($dailyOrders[$day]);
            $daily[$day]['commission_minor'] = ($daily[$day]['commission_minor'] ?? 0) + $commission;
            $totals['gross'] += $gross;
            $totals['discounts'] += Money::minor((string) $i->discounts);
            $totals['taxes'] += Money::minor((string) $i->taxes);
            $totals['refunds'] += $refund;
            $totals['commission'] += $commission;
            $totals['seller_costs'] += $cost;
            $details[] = ['order_item_id' => $i->id, 'order_number' => $i->order_number, 'title' => $snapshot['title'], 'format' => $format, 'seller_id' => $i->seller_id, 'quantity' => $i->quantity, 'gross' => Money::decimal($gross), 'refunds' => Money::decimal($refund), 'commission' => Money::decimal($commission), 'seller_costs' => Money::decimal($cost)];
        }ksort($daily);
        $page = (int) ($d['page'] ?? 1);
        $redemptions = DB::table('promotion_redemptions')->whereIn('order_id', array_keys($orders))->count();

        return ['currency' => $d['currency'], 'from' => $d['from'], 'to' => $d['to'], 'seller_id' => $seller, 'source' => 'verified_captures', 'orders' => count($orders), 'units' => $rows->sum('quantity'), 'totals' => [...array_map(fn ($n) => Money::decimal($n), $totals), 'net_retail' => Money::decimal($totals['gross'] - $totals['refunds'])], 'daily' => array_values($daily), 'books' => array_values($books), 'formats' => array_values($formats), 'sellers' => $r->attributes->get('seller') ? [] : array_values($sellers), 'promotion_redemptions' => $redemptions, 'items' => ['data' => array_slice($details, ($page - 1) * 50, 50), 'current_page' => $page, 'last_page' => max(1, (int) ceil(count($details) / 50)), 'total' => count($details)], 'notice' => 'Sales are captured in the selected period. Refunds and actual costs reflect their current recorded position. Net retail includes tax/shipping and is not seller payout. Commission and costs require Phase 7 facts; no conversion or inferred fees.'];
    }
}
