<?php

namespace App\Modules\PrintOnDemand\Services;

use App\Modules\DigitalDelivery\Services\EntitlementService;
use App\Modules\DigitalDelivery\Services\FileVersionService;
use App\Modules\Orders\Services\FulfillmentService;
use App\Modules\PrintOnDemand\Contracts\PodAdapter;
use App\Modules\PrintOnDemand\Jobs\SubmitPodOrder;
use App\Modules\Shipping\Services\ShipmentService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class PodService
{
    public function __construct(private PodAdapter $adapter) {}

    public function enabled(): bool
    {
        return app()->environment(['local', 'testing']) && config('fulfillment.mock_enabled') && config('fulfillment.pod_mode') === 'mock';
    }

    public function provider(): object
    {
        abort_unless($this->enabled(), 503, 'Real POD integration blocked: approved provider access is unavailable.');
        DB::table('pod_providers')->insertOrIgnore(['name' => 'Deterministic test provider', 'code' => 'mock', 'configuration_reference' => 'env:POD_MOCK_WEBHOOK_SECRET', 'enabled' => true, 'capability_json' => json_encode(['mode' => 'mock', 'territories' => ['US', 'CA'], 'formats' => ['paperback', 'hardcover'], 'production' => false])]);

        return DB::table('pod_providers')->where('code', 'mock')->first();
    }

    public function productInput(int $skuId): array
    {
        $sku = DB::table('skus')->find($skuId) ?? abort(404);
        $e = DB::table('editions')->find($sku->edition_id);
        $assets = [];
        foreach (['print', 'print_cover'] as $role) {
            $v = app(FileVersionService::class)->current($skuId, $role);
            if ($v && app(FileVersionService::class)->usable($v)) {
                $assets[$role] = ['version_id' => $v->id, 'checksum' => $v->checksum];
            }
        }

        return ['sku_id' => $skuId, 'specifications' => json_decode($e->specifications ?? '{}', true), 'assets' => $assets];
    }

    public function validate(int $skuId): object
    {
        return DB::transaction(function () use ($skuId) {
            DB::table('skus')->where('id', $skuId)->lockForUpdate()->first() ?? abort(404);
            $provider = $this->provider();
            $input = $this->productInput($skuId);
            $fingerprint = hash('sha256', json_encode($input));
            $old = DB::table('pod_products')->where('sku_id', $skuId)->where('provider_id', $provider->id)->orderByDesc('version')->first();
            if ($old && $old->asset_fingerprint === $fingerprint) {
                return $old;
            }
            $result = $this->adapter->validateProduct($input);
            $version = ($old?->version ?? 0) + 1;
            $id = DB::table('pod_products')->insertGetId(['sku_id' => $skuId, 'provider_id' => $provider->id, 'external_product_id' => 'mock_product_'.$skuId.'_v'.$version, 'print_specs_version' => (string) $version, 'version' => $version, 'validation_status' => $result['ready'] ? 'ready' : 'invalid', 'specifications' => json_encode($input), 'validation_errors' => json_encode($result['errors']), 'asset_fingerprint' => $fingerprint, 'validated_at' => now()]);
            Audit::record('pod.product_validated', 'sku:'.$skuId, ['version' => $version, 'ready' => $result['ready'], 'mode' => 'mock']);

            return DB::table('pod_products')->find($id);
        });
    }

    public function quote(int $sku, int $quantity, array $address, string $currency): array
    {
        if (! $this->enabled()) {
            return ['mode' => 'blocked', 'provider' => null, 'reason' => 'No contracted POD provider', 'shipping_minor' => null];
        }
        $p = $this->validate($sku);
        abort_unless($p->validation_status === 'ready', 409, 'POD readiness validation failed. Review seller POD readiness.');
        $input = json_decode($p->specifications, true);
        $input['version'] = $p->version;
        $input['asset_fingerprint'] = $p->asset_fingerprint;

        return [...$this->adapter->quote($input, $quantity, $address, $currency), 'provider_id' => $p->provider_id, 'product_id' => $p->id];
    }

    public function persistQuotes(string $quoteId, array $snapshot): void
    {
        foreach ($snapshot['items'] as $line) {
            $q = $line['pod_quote'] ?? null;
            if (($q['mode'] ?? '') !== 'mock') {
                continue;
            }
            DB::table('pod_quotes')->insertOrIgnore(['provider_id' => $q['provider_id'], 'sku_id' => $line['sku_id'], 'checkout_quote_reference' => $quoteId, 'currency' => $snapshot['currency'], 'print_cost' => Money::decimal($q['print_minor']), 'shipping_cost' => Money::decimal($q['shipping_minor']), 'tax_snapshot' => json_encode($q['tax']), 'snapshot' => json_encode($q), 'quote_expiry' => DB::table('checkout_quotes')->where('id', $quoteId)->value('expires_at'), 'provider_quote_ref' => $q['reference']]);
        }
    }

    public function prepare(object $item, object $order): void
    {
        $snapshot = json_decode($item->snapshot, true);
        $quote = DB::table('pod_quotes')->where('checkout_quote_reference', DB::table('checkout_sessions')->where('id', $order->checkout_session_id)->value('quote_id'))->where('sku_id', $item->sku_id)->first();
        $provider = $this->enabled() ? $this->provider() : null;
        DB::table('pod_orders')->insertOrIgnore(['order_item_id' => $item->id, 'provider_id' => $provider?->id, 'idempotency_key' => 'phase6:print:'.$item->id, 'pod_quote_id' => $quote?->id, 'status' => $provider && $quote ? 'queued' : 'blocked', 'created_at' => now(), 'updated_at' => now()]);
        $pod = DB::table('pod_orders')->where('order_item_id', $item->id)->first();
        if (! $provider || ! $quote) {
            app(FulfillmentService::class)->exception($item->id, 'provider_blocked', 'Configure an approved provider; this order has no authorized POD quote.', $pod->id);

            return;
        }
        if (in_array($pod->status, ['queued', 'error'], true) && ! $pod->cancellation_requested) {
            DB::table('order_items')->where('id', $item->id)->update(['fulfillment_status' => 'queued']);
            SubmitPodOrder::dispatch($pod->id)->afterCommit();
        }
    }

    public function submit(int $id): void
    {
        $pod = DB::transaction(function () use ($id) {
            $p = DB::table('pod_orders')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if (in_array($p->status, ['accepted', 'in_production', 'shipped', 'delivered', 'cancelled', 'rejected'], true)) {
                return $p;
            }
            abort_unless(in_array($p->status, ['queued', 'submitting', 'error'], true) && ! $p->cancellation_requested, 409, 'POD submission is held or blocked.');
            $item = DB::table('order_items')->find($p->order_item_id);
            $order = DB::table('orders')->find($item->order_id);
            abort_unless(app(EntitlementService::class)->paid($order) && app(EntitlementService::class)->rights($item, $order) && Money::minor((string) $item->refunded_amount) === 0, 409, 'Payment or rights no longer permit printing.');
            $quote = DB::table('pod_quotes')->find($p->pod_quote_id) ?? abort(409, 'POD quote missing.');
            abort_if(now()->gte($quote->quote_expiry), 409, 'Provider quote expired. Review costs before printing; do not alter paid order amounts.');
            $qs = json_decode($quote->snapshot, true);
            $product = $this->productInput($item->sku_id);
            abort_unless(hash('sha256', json_encode($product)) === $qs['asset_fingerprint'], 409, 'Print asset/spec version changed; manual review required.');
            $address = DB::table('order_addresses')->where('order_id', $order->id)->where('type', 'shipping')->value('snapshot');
            $a = json_decode($address ?? '{}', true);
            $a = isset($a['encrypted']) ? json_decode(Crypt::decryptString($a['encrypted']), true) : $a;
            abort_unless(in_array($a['country'] ?? '', ['US', 'CA'], true) && $a['country'] === app(EntitlementService::class)->market($order), 409, 'Shipping territory mismatch.');
            $request = ['item_id' => $item->id, 'quantity' => $item->quantity, 'product' => $product, 'quote_reference' => $quote->provider_quote_ref, 'currency' => $quote->currency, 'address' => $a, 'mode' => 'mock'];
            $hash = hash('sha256', json_encode($request));
            abort_if($p->request_fingerprint && $p->request_fingerprint !== $hash, 409, 'Submission fingerprint conflict. Do not create another print order.');
            DB::table('pod_orders')->where('id', $id)->update(['status' => 'submitting', 'request_fingerprint' => $hash, 'submission_snapshot' => $p->submission_snapshot ?? Crypt::encryptString(json_encode($request)), 'attempt_count' => $p->attempt_count + 1, 'retry_after' => now()->addMinutes(2), 'updated_at' => now()]);

            return DB::table('pod_orders')->find($id);
        });
        if (in_array($pod->status, ['accepted', 'in_production', 'shipped', 'delivered', 'cancelled', 'rejected'], true)) {
            return;
        }
        try {
            $result = $this->adapter->getOrder($pod->external_id, $pod->idempotency_key);
            if (! $result) {
                $result = $this->adapter->submitOrder(json_decode(Crypt::decryptString($pod->submission_snapshot), true), $pod->idempotency_key);
            }
            DB::transaction(function () use ($pod, $result) {
                $p = DB::table('pod_orders')->where('id', $pod->id)->lockForUpdate()->first();
                abort_if($p->external_id && $p->external_id !== $result['external_id'], 409, 'Provider ID conflict.');
                DB::table('pod_orders')->where('id', $p->id)->update(['external_id' => $result['external_id'], 'submitted_at' => $p->submitted_at ?? now(), 'updated_at' => now()]);
                $this->apply($p->id, ['id' => 'submission:'.$p->id, 'state' => $result['state'], 'occurred_at' => now()->toIso8601String()]);
            });
        } catch (\Throwable $e) {
            app(FulfillmentService::class)->exception($pod->order_item_id, 'provider_outcome_unknown', 'Reconcile using the existing idempotency key; never replace the print request.', $pod->id);
            Audit::record('pod.submission_ambiguous', 'pod_order:'.$pod->id);
            throw $e;
        }
    }

    public function apply(int $id, array $event): void
    {
        DB::transaction(function () use ($id, $event) {
            $pod = DB::table('pod_orders')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            $state = $this->adapter->mapStatus($event['state']);
            if (str_starts_with($event['id'], 'submission:') || str_starts_with($event['id'], 'cancel:')) {
                DB::table('pod_events')->insertOrIgnore(['pod_order_id' => $id, 'provider_id' => $pod->provider_id, 'event_id' => 'internal:'.$event['id'], 'status' => $state, 'payload_hash' => hash('sha256', json_encode($event)), 'normalized_payload' => json_encode($event), 'processing_status' => 'processed', 'received_at' => now(), 'processed_at' => now()]);
            }
            $rank = ['blocked' => 0, 'pending_validation' => 0, 'queued' => 1, 'submitting' => 2, 'accepted' => 3, 'in_production' => 4, 'shipped' => 5, 'delivered' => 6];
            if (in_array($pod->status, ['cancelled', 'rejected'], true) && $state !== $pod->status) {
                app(FulfillmentService::class)->exception($pod->order_item_id, 'provider_state_conflict', 'Provider changed a terminal state; review before replacement.', $id);

                return;
            }
            if (($rank[$state] ?? -1) < ($rank[$pod->status] ?? 0) && isset($rank[$state])) {
                return;
            }
            if (in_array($pod->status, ['shipped', 'delivered'], true) && in_array($state, ['cancelled', 'rejected', 'error'], true)) {
                app(FulfillmentService::class)->exception($pod->order_item_id, 'provider_state_conflict', 'Late provider exception after shipping; investigate.', $id);

                return;
            }
            DB::table('pod_orders')->where('id', $id)->update(['status' => $state, 'provider_state' => $state, 'exception' => in_array($state, ['error', 'rejected'], true) ? 'Provider requires review' : null, 'updated_at' => now()]);
            DB::table('order_items')->where('id', $pod->order_item_id)->update(['fulfillment_status' => $pod->cancellation_requested && $state !== 'cancelled' ? 'on_hold' : $state, 'updated_at' => now()]);
            if (in_array($state, ['rejected', 'error'], true)) {
                app(FulfillmentService::class)->exception($pod->order_item_id, 'provider_'.$state, 'Correct provider rejection with a reviewed replacement or cancellation.', $id);
            }
            app(ShipmentService::class)->apply($pod, $event);
            app(ShipmentService::class)->notify($pod->order_item_id, $state);
            if (in_array($state, ['accepted', 'in_production', 'shipped', 'delivered'], true) && ! $pod->cancellation_requested) {
                DB::table('fulfillment_exceptions')->where('pod_order_id', $id)->whereIn('category', ['provider_outcome_unknown', 'submission_review'])->where('status', 'open')->update(['status' => 'resolved', 'resolution_reason' => 'Existing provider request reconciled', 'resolved_at' => now(), 'version' => DB::raw('version + 1'), 'updated_at' => now()]);
            }
            Audit::record('pod.status_changed', 'pod_order:'.$id, ['state' => $state, 'mode' => 'mock']);
            if ($pod->external_id && $this->enabled()) {
                DB::table('mock_pod_requests')->where('external_id', $pod->external_id)->update(['response' => json_encode(['external_id' => $pod->external_id, 'state' => $state, 'mode' => 'mock'])]);
            }
        });
    }

    public function cancel(int $id, string $reason): void
    {
        $pod = DB::table('pod_orders')->find($id) ?? abort(404);
        DB::table('pod_orders')->where('id', $id)->update(['cancellation_requested' => true]);
        if (in_array($pod->status, ['queued', 'blocked', 'pending_validation'], true)) {
            $this->apply($id, ['id' => 'cancel:'.$id, 'state' => 'cancelled', 'occurred_at' => now()->toIso8601String()]);
        } else {
            $result = $this->adapter->getOrder($pod->external_id, $pod->idempotency_key) ?? abort(409, 'Provider result unknown; reconcile before cancelling.');
            $result = $this->adapter->cancelOrder($result['external_id'], $pod->idempotency_key);
            $this->apply($id, ['id' => 'cancel:'.$id, 'state' => $result['state'], 'occurred_at' => now()->toIso8601String()]);
        }
        Audit::record('pod.cancelled', 'pod_order:'.$id, ['reason' => $reason]);
    }
}
