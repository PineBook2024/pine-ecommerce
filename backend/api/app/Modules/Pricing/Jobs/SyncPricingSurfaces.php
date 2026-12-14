<?php

namespace App\Modules\Pricing\Jobs;

use App\Jobs\SyncBookSearch;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class SyncPricingSurfaces implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $eventId) {}

    public function backoff(): array
    {
        return [10, 30, 120, 300];
    }

    public function handle(): void
    {
        $event = DB::table('pricing_sync_events')->find($this->eventId);
        if (! $event || $event->delivered_at) {
            return;
        }
        DB::table('pricing_sync_events')->where('id', $event->id)->increment('attempts');
        try {
            if ($event->book_id) {
                (new SyncBookSearch($event->book_id))->handle();
            }
            $url = config('pricing.revalidation_url');
            $token = config('pricing.revalidation_token');
            if ($url && $token) {
                Http::timeout(10)->withToken($token)->post($url, ['book_id' => $event->book_id, 'sku_id' => $event->sku_id, 'version' => $event->version])->throw();
            } elseif ($url || $token) {
                throw new RuntimeException('Pricing revalidation is incompletely configured.');
            }
            DB::table('pricing_sync_events')->where('id', $event->id)->update(['delivered_at' => now(), 'last_error' => null]);
        } catch (\Throwable $error) {
            DB::table('pricing_sync_events')->where('id', $event->id)->update(['last_error' => 'Revalidation or search synchronization failed']);
            throw $error;
        }
    }
}
