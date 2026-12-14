<?php

namespace App\Modules\Pricing\Services;

use App\Modules\Pricing\Events\PricePublished;
use App\Modules\Pricing\Events\PromotionChanged;
use App\Modules\Pricing\Jobs\SyncPricingSurfaces;
use Illuminate\Support\Facades\DB;

class PricingCacheInvalidator
{
    public function published(PricePublished $event): void
    {
        $id = DB::table('pricing_sync_events')->insertGetId(['event_key' => 'price:'.$event->skuId.':'.$event->currency.':'.$event->version, 'sku_id' => $event->skuId, 'book_id' => $event->bookId, 'currency' => $event->currency, 'version' => $event->version, 'published_at' => now()]);
        DB::afterCommit(function () use ($event, $id) {
            event($event);
            SyncPricingSurfaces::dispatch($id);
        });
    }

    public function promotion(int $id, int $version): void
    {
        $eventId = DB::table('pricing_sync_events')->insertGetId(['event_key' => 'promotion:'.$id.':'.$version, 'version' => $version, 'published_at' => now()]);
        DB::afterCommit(function () use ($id, $version, $eventId) {
            event(new PromotionChanged($id, $version));
            SyncPricingSurfaces::dispatch($eventId);
        });
    }
}
