<?php

namespace App\Modules\PrintOnDemand\Jobs;

use App\Modules\Orders\Jobs\FulfillOrder;
use App\Modules\PrintOnDemand\Contracts\PodAdapter;
use App\Modules\PrintOnDemand\Services\PodService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ReconcileFulfillment implements ShouldQueue
{
    use Queueable;

    public function handle(PodService $s, PodAdapter $adapter): void
    {
        DB::table('order_items')->where('fulfillment_status', 'fulfillment_pending')->distinct()->limit(50)->pluck('order_id')->each(fn ($id) => FulfillOrder::dispatch($id));
        DB::table('pod_events')->where('processing_status', 'received')->where('attempts', '<', 20)->limit(100)->pluck('id')->each(fn ($id) => ProcessPodEvent::dispatch($id));
        if (! $s->enabled()) {
            return;
        }
        foreach (DB::table('pod_orders')->whereIn('status', ['queued', 'submitting', 'accepted', 'in_production', 'shipped'])->where(fn ($q) => $q->whereNull('retry_after')->orWhere('retry_after', '<=', now()))->limit(50)->get() as $p) {
            if (in_array($p->status, ['queued', 'submitting'], true)) {
                SubmitPodOrder::dispatch($p->id);

                continue;
            }
            $result = $adapter->getOrder($p->external_id, $p->idempotency_key);
            if ($result) {
                $event = $adapter->mapWebhook(['id' => 'poll:'.$p->id.':'.$result['state'], 'external_id' => $result['external_id'], 'state' => $result['state']]);
                DB::table('pod_events')->insertOrIgnore(['pod_order_id' => $p->id, 'provider_id' => $p->provider_id, 'event_id' => 'mock:'.$event['id'], 'status' => $event['state'], 'payload_hash' => hash('sha256', json_encode($event)), 'normalized_payload' => json_encode($event), 'received_at' => now()]);
                $stored = DB::table('pod_events')->where('event_id', 'mock:'.$event['id'])->first();
                if ($stored->processing_status === 'received') {
                    ProcessPodEvent::dispatch($stored->id);
                }
            }
        }
    }
}
