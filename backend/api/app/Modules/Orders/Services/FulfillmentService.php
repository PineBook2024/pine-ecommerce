<?php

namespace App\Modules\Orders\Services;

use App\Modules\DigitalDelivery\Services\EntitlementService;
use App\Modules\PrintOnDemand\Services\PodService;
use App\Modules\Shipping\Services\ShipmentService;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class FulfillmentService
{
    public function exception(int $item, string $category, string $action, ?int $pod = null): void
    {
        DB::table('fulfillment_exceptions')->insertOrIgnore(['order_item_id' => $item, 'pod_order_id' => $pod, 'dedupe_key' => $item.':'.$category, 'category' => $category, 'next_action' => $action, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('fulfillment_exceptions')->where('dedupe_key', $item.':'.$category)->where('status', 'resolved')->update(['status' => 'open', 'resolved_at' => null, 'resolution_reason' => null, 'version' => DB::raw('version + 1'), 'updated_at' => now()]);
        DB::table('order_items')->where('id', $item)->update(['fulfillment_status' => 'on_hold', 'updated_at' => now()]);
    }

    public function fulfill(int $orderId): void
    {
        foreach (DB::table('order_items')->where('order_id', $orderId)->pluck('id') as $id) {
            try {
                DB::transaction(function () use ($orderId, $id) {
                    $o = DB::table('orders')->where('id', $orderId)->lockForUpdate()->first() ?? abort(404);
                    $i = DB::table('order_items')->where('id', $id)->lockForUpdate()->first();
                    abort_unless(app(EntitlementService::class)->paid($o), 409, 'Order is not eligible for fulfillment.');
                    abort_unless(app(EntitlementService::class)->rights($i, $o), 409, 'Current territory or rights prevent fulfillment.');
                    if (Money::minor((string) $i->refunded_amount) > 0) {
                        return;
                    }
                    $snapshot = json_decode($i->snapshot, true);
                    if (($snapshot['fulfillment_method'] ?? '') === 'digital') {
                        app(EntitlementService::class)->grant($i, $o);
                        app(ShipmentService::class)->notify($i->id, 'digital_available');
                        DB::table('fulfillment_exceptions')->where('order_item_id', $i->id)->where('category', 'eligibility_or_assets')->where('status', 'open')->update(['status' => 'resolved', 'resolution_reason' => 'Eligibility and pinned file verified on safe retry', 'resolved_at' => now(), 'version' => DB::raw('version + 1'), 'updated_at' => now()]);
                    } else {
                        app(PodService::class)->prepare($i, $o);
                    }
                });
            } catch (HttpExceptionInterface $e) {
                $this->exception($id, 'eligibility_or_assets', 'Review paid state, territory, rights and approved purchase file.');
            }
        }
    }

    public function view(int $orderId, ?int $customer = null, ?int $seller = null): array
    {
        $o = DB::table('orders')->where('id', $orderId)->when($customer !== null, fn ($q) => $q->where('customer_id', $customer))->first() ?? abort(404);
        $items = DB::table('order_items')->where('order_id', $o->id)->when($seller !== null, fn ($q) => $q->where('seller_id', $seller))->get();
        abort_if($items->isEmpty(), 404);

        return ['order_id' => $o->id, 'mode' => config('fulfillment.pod_mode'), 'production_pod_status' => config('fulfillment.production_provider_status'), 'items' => $items->map(function ($i) use ($seller) {
            $s = json_decode($i->snapshot, true);
            $pod = DB::table('pod_orders')->where('order_item_id', $i->id)->first();
            $e = DB::table('digital_entitlements')->where('order_item_id', $i->id)->first();

            return ['order_item_id' => $i->id, 'title' => $s['title'] ?? 'Purchased edition', 'format' => $s['format'] ?? '', 'status' => $i->fulfillment_status, 'entitlement_id' => $seller === null ? $e?->id : null, 'digital_status' => $e?->status, 'pod_order_id' => $pod?->id, 'pod_state' => $pod?->status, 'events' => $pod ? DB::table('pod_events')->where('pod_order_id', $pod->id)->orderBy('received_at')->get(['status', 'received_at', 'processing_status']) : [], 'exceptions' => DB::table('fulfillment_exceptions')->where('order_item_id', $i->id)->where('status', 'open')->get(['category', 'next_action'])];
        })->all(), 'shipments' => app(ShipmentService::class)->rows($items->pluck('id')->all())];
    }

    public function refund(int $order, array $itemIds, string $reason): void
    {
        app(EntitlementService::class)->revokeOrder($order, $reason, $itemIds);
        foreach (DB::table('pod_orders')->whereIn('order_item_id', $itemIds)->get() as $pod) {
            DB::table('pod_orders')->where('id', $pod->id)->update(['cancellation_requested' => true, 'updated_at' => now()]);
            $this->exception($pod->order_item_id, 'refund_cancel_review', 'Payment changed. Review provider cancellation cutoff; do not assume cancellation.', $pod->id);
        }
    }
}
