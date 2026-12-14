<?php

namespace App\Modules\PrintOnDemand\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\PrintOnDemand\Contracts\PodAdapter;
use App\Modules\PrintOnDemand\Jobs\ProcessPodEvent;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PodWebhookController extends Controller
{
    public function receive(Request $r, string $provider, PodAdapter $adapter): array
    {
        abort_unless($provider === 'mock', 503, 'Production POD provider integration is blocked.');
        $raw = $r->getContent();
        abort_if(strlen($raw) > 262144, 413);
        $adapter->verifyWebhook($raw, $r->header('X-Pod-Signature', ''));
        $payload = json_decode($raw, true);
        abort_unless(is_array($payload), 422);
        validator($payload, ['id' => 'required|string|max:150', 'external_id' => 'required|string|max:150', 'state' => 'required|in:accepted,in_production,shipped,delivered,error,rejected,cancelled', 'occurred_at' => 'sometimes|date'])->validate();
        $event = $adapter->mapWebhook($payload);
        $pod = DB::table('pod_orders')->where('external_id', $event['external_id'])->first() ?? abort(409, 'Provider ID is not yet linked; retry after reconciliation.');
        $key = $provider.':'.$event['id'];
        DB::transaction(function () use ($pod, $event, $key, $raw) {
            DB::table('pod_events')->insertOrIgnore(['pod_order_id' => $pod->id, 'provider_id' => $pod->provider_id, 'event_id' => $key, 'status' => $event['state'], 'payload_hash' => hash('sha256', $raw), 'normalized_payload' => json_encode($event), 'received_at' => now()]);
            $e = DB::table('pod_events')->where('event_id', $key)->first();
            abort_unless($e->pod_order_id === $pod->id && hash_equals($e->payload_hash, hash('sha256', $raw)), 409, 'Provider event ID conflict.');
            if ($e->processing_status === 'received') {
                ProcessPodEvent::dispatch($e->id)->afterCommit();
            }
        });

        return ['data' => ['accepted' => true, 'mode' => 'mock']];
    }
}
