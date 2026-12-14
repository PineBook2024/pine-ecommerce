<?php

namespace App\Modules\PrintOnDemand\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Orders\Jobs\FulfillOrder;
use App\Modules\Orders\Services\FulfillmentService;
use App\Modules\PrintOnDemand\Jobs\SubmitPodOrder;
use App\Modules\PrintOnDemand\Jobs\ValidatePodProduct;
use App\Modules\PrintOnDemand\Services\PodService;
use App\Modules\Shipping\Services\ShipmentService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class FulfillmentController extends Controller
{
    public function customer(Request $r, int $id): array
    {
        return ['data' => app(FulfillmentService::class)->view($id, $r->user()->id)];
    }

    public function customerShipments(Request $r, int $id): array
    {
        return ['data' => $this->customer($r, $id)['data']['shipments']];
    }

    public function seller(Request $r, int $id): array
    {
        return ['data' => app(FulfillmentService::class)->view($id, null, $r->attributes->get('seller')->id)];
    }

    public function products(Request $r): array
    {
        $r->validate(['page' => 'sometimes|integer|min:1']);
        $page = DB::table('skus')->join('seller_listings as l', 'l.id', '=', 'skus.listing_id')->join('editions as e', 'e.id', '=', 'skus.edition_id')->join('books as b', 'b.id', '=', 'l.book_id')->where('l.seller_id', $r->attributes->get('seller')->id)->where('skus.fulfillment_method', 'pod')->select('skus.id', 'skus.edition_id', 'b.title', 'e.edition_format')->orderBy('skus.id')->paginate(20);
        $page->setCollection($page->getCollection()->map(function ($sku) {
            $p = DB::table('pod_products')->where('sku_id', $sku->id)->orderByDesc('version')->first();

            return [...(array) $sku, 'readiness_status' => $p?->validation_status ?? 'pending_validation', 'product_version' => $p?->version, 'errors' => json_decode($p?->validation_errors ?? '[]', true), 'production_pod_status' => config('fulfillment.production_provider_status')];
        }));

        return ['data' => $page];
    }

    public function validateProduct(Request $r, int $id): array
    {
        $sku = DB::table('skus')->join('seller_listings as l', 'l.id', '=', 'skus.listing_id')->where('l.seller_id', $r->attributes->get('seller')->id)->where('skus.edition_id', $id)->where('skus.fulfillment_method', 'pod')->select('skus.id')->first() ?? abort(404);
        app(PodService::class)->provider();
        ValidatePodProduct::dispatch($sku->id);
        Audit::record('pod.validation_requested', 'edition:'.$id);

        return ['data' => ['queued' => true, 'mode' => 'mock']];
    }

    public function exceptions(Request $r): array
    {
        $d = $r->validate(['status' => 'sometimes|in:open,resolved', 'category' => 'sometimes|string|max:100', 'q' => 'sometimes|string|max:100', 'page' => 'sometimes|integer|min:1']);

        return ['data' => DB::table('fulfillment_exceptions')->when(isset($d['status']), fn ($q) => $q->where('status', $d['status']))->when(isset($d['category']), fn ($q) => $q->where('category', $d['category']))->when(! empty($d['q']), fn ($q) => $q->where(fn ($q) => $q->where('category', 'like', '%'.$d['q'].'%')->orWhere('next_action', 'like', '%'.$d['q'].'%')))->orderByDesc('id')->paginate(20)];
    }

    public function retry(Request $r, int $id): array
    {
        $d = $r->validate(['version' => 'required|integer|min:1', 'reason' => 'required|string|min:8|max:500']);

        return DB::transaction(function () use ($r, $id, $d) {
            $e = DB::table('fulfillment_exceptions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_unless($e->status === 'open' && $e->version === $d['version'], 409, 'Exception version changed or closed.');
            if ($e->pod_order_id) {
                $p = DB::table('pod_orders')->find($e->pod_order_id);
                abort_unless(in_array($p->status, ['queued', 'submitting', 'error'], true) && ! $p->cancellation_requested, 409, 'Provider state does not permit retry. Reconcile or cancel; do not duplicate a print job.');
                SubmitPodOrder::dispatch($p->id)->afterCommit();
            } else {
                $item = DB::table('order_items')->find($e->order_item_id);
                FulfillOrder::dispatch($item->order_id)->afterCommit();
            }
            DB::table('fulfillment_exceptions')->where('id', $id)->update(['version' => $e->version + 1, 'assigned_admin_id' => $r->user()->id, 'updated_at' => now()]);
            Audit::record('fulfillment.retry', 'exception:'.$id, ['reason' => $d['reason']]);

            return ['data' => ['queued' => true, 'version' => $e->version + 1]];
        });
    }

    public function resolve(Request $r, int $id): array
    {
        $d = $r->validate(['version' => 'required|integer|min:1', 'reason' => 'required|string|min:8|max:500']);
        $n = DB::table('fulfillment_exceptions')->where('id', $id)->where('version', $d['version'])->where('status', 'open')->update(['status' => 'resolved', 'resolution_reason' => trim(strip_tags($d['reason'])), 'resolved_at' => now(), 'assigned_admin_id' => $r->user()->id, 'version' => $d['version'] + 1, 'updated_at' => now()]);
        abort_unless($n, 409, 'Exception changed or resolved.');
        Audit::record('fulfillment.exception_resolved', 'exception:'.$id, ['reason' => $d['reason']]);

        return ['data' => ['resolved' => true]];
    }

    public function podOrders(Request $r): array
    {
        $d = $r->validate(['status' => 'sometimes|in:blocked,pending_validation,queued,submitting,accepted,in_production,shipped,delivered,rejected,error,cancelled', 'page' => 'sometimes|integer|min:1']);

        return ['data' => DB::table('pod_orders')->when(isset($d['status']), fn ($q) => $q->where('status', $d['status']))->orderByDesc('id')->paginate(20, ['id', 'order_item_id', 'status', 'provider_state', 'attempt_count', 'external_id', 'submitted_at', 'cancellation_requested'])];
    }

    public function podOrder(Request $r, int $id): array
    {
        $p = DB::table('pod_orders')->find($id) ?? abort(404);
        $q = $p->pod_quote_id ? DB::table('pod_quotes')->find($p->pod_quote_id) : null;

        return ['data' => ['id' => $p->id, 'order_item_id' => $p->order_item_id, 'status' => $p->status, 'provider_state' => $p->provider_state, 'external_id' => $p->external_id, 'attempt_count' => $p->attempt_count, 'submitted_at' => $p->submitted_at, 'exception' => $p->exception, 'cancellation_requested' => $p->cancellation_requested, 'mode' => $p->provider_id ? DB::table('pod_providers')->where('id', $p->provider_id)->value('code') : 'blocked', 'production_pod_status' => config('fulfillment.production_provider_status'), 'costs' => $q ? ['currency' => $q->currency, 'print_cost' => Money::decimal(Money::minor((string) $q->print_cost)), 'shipping_cost' => Money::decimal(Money::minor((string) $q->shipping_cost)), 'quote_expiry' => $q->quote_expiry, 'provider_quote_ref' => $q->provider_quote_ref] : null, 'events' => DB::table('pod_events')->where('pod_order_id', $id)->orderBy('received_at')->get(['id', 'event_id', 'status', 'received_at', 'processing_status', 'error_code', 'attempts']), 'shipments' => app(ShipmentService::class)->rows([$p->order_item_id])]];
    }

    public function cancel(Request $r, int $id): array
    {
        $d = $r->validate(['reason' => 'required|string|min:8|max:500']);
        app(PodService::class)->cancel($id, trim(strip_tags($d['reason'])));

        return $this->podOrder($r, $id);
    }

    public function shipments(Request $r): array
    {
        $d = $r->validate(['status' => 'sometimes|in:shipped,delivered', 'q' => 'sometimes|string|max:100', 'page' => 'sometimes|integer|min:1']);
        $page = DB::table('shipments')->when(isset($d['status']), fn ($q) => $q->where('status', $d['status']))->when(! empty($d['q']), fn ($q) => $q->where('tracking', 'like', '%'.$d['q'].'%'))->orderByDesc('id')->paginate(20, ['order_item_id']);
        $page->setCollection(collect(app(ShipmentService::class)->rows($page->getCollection()->pluck('order_item_id')->all())));

        return ['data' => $page];
    }
}
