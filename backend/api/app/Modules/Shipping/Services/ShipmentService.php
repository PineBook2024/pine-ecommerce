<?php

namespace App\Modules\Shipping\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ShipmentService
{
    public function notify(int $itemId, string $state): void
    {
        $item = DB::table('order_items')->find($itemId);
        $o = DB::table('orders')->find($item->order_id);
        $seller = DB::table('sellers')->find($item->seller_id);
        foreach (array_unique([$o->customer_id, $seller->owner_user_id]) as $user) {
            $key = 'item:'.$itemId.':'.$state.':'.$user;
            $new = DB::table('fulfillment_notifications')->insertOrIgnore(['user_id' => $user, 'subject_ref' => 'order_item:'.$itemId, 'notification_type' => $state, 'dedupe_key' => $key, 'delivery_status' => 'sent', 'sent_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            if ($new) {
                DB::table('notifications')->insert(['id' => (string) Str::uuid(), 'type' => 'fulfillment.'.$state, 'notifiable_type' => User::class, 'notifiable_id' => $user, 'data' => json_encode(['order_id' => $o->id, 'order_item_id' => $itemId, 'status' => $state, 'message' => 'Order item fulfillment updated: '.$state]), 'created_at' => now(), 'updated_at' => now()]);
            }
        }
    }

    public function apply(object $pod, array $event): void
    {
        if (! in_array($event['state'], ['shipped', 'delivered'], true)) {
            return;
        }
        DB::table('shipments')->insertOrIgnore(['pod_order_id' => $pod->id, 'order_item_id' => $pod->order_item_id, 'tracking' => $event['tracking'] ?? '', 'carrier' => $event['carrier'] ?? '', 'status' => $event['state'], 'tracking_url' => $this->safeUrl($event['tracking_url'] ?? null), 'shipped_at' => $event['occurred_at'], 'delivered_at' => $event['state'] === 'delivered' ? $event['occurred_at'] : null, 'created_at' => now(), 'updated_at' => now()]);
        $s = DB::table('shipments')->where('pod_order_id', $pod->id)->lockForUpdate()->first();
        if ($s->status !== 'delivered') {
            DB::table('shipments')->where('id', $s->id)->update(['status' => $event['state'], 'delivered_at' => $event['state'] === 'delivered' ? $event['occurred_at'] : null, 'updated_at' => now()]);
        }
        DB::table('shipment_events')->insertOrIgnore(['shipment_id' => $s->id, 'external_event_id' => $pod->provider_id.':'.$event['id'], 'status' => $event['state'], 'occurred_at' => $event['occurred_at'], 'received_at' => now()]);
    }

    private function safeUrl(?string $url): ?string
    {
        if (! $url) {
            return null;
        }$host = strtolower(parse_url($url, PHP_URL_HOST) ?? '');

        return parse_url($url, PHP_URL_SCHEME) === 'https' && in_array($host, ['www.ups.com', 'www.fedex.com', 'tools.usps.com', 'www.canadapost-postescanada.ca'], true) ? $url : null;
    }

    public function rows(array $items): array
    {
        return DB::table('shipments')->whereIn('order_item_id', $items)->orderBy('id')->get()->map(fn ($s) => ['id' => $s->id, 'order_item_id' => $s->order_item_id, 'carrier' => $s->carrier, 'tracking_number' => $s->tracking, 'tracking_url' => $s->tracking_url, 'status' => $s->status, 'shipped_at' => $s->shipped_at, 'delivered_at' => $s->delivered_at, 'events' => DB::table('shipment_events')->where('shipment_id', $s->id)->orderBy('occurred_at')->get(['status', 'occurred_at'])])->all();
    }
}
