<?php

namespace App\Modules\PrintOnDemand\Jobs;

use App\Modules\PrintOnDemand\Services\PodService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ProcessPodEvent implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $eventId) {}

    public function backoff(): array
    {
        return [30, 120, 600];
    }

    public function handle(PodService $s): void
    {
        DB::table('pod_events')->where('id', $this->eventId)->increment('attempts');
        try {
            DB::transaction(function () use ($s) {
                $e = DB::table('pod_events')->where('id', $this->eventId)->lockForUpdate()->first() ?? abort(404);
                if ($e->processing_status === 'processed') {
                    return;
                }$s->apply($e->pod_order_id, json_decode($e->normalized_payload, true));
                DB::table('pod_events')->where('id', $e->id)->update(['processing_status' => 'processed', 'processed_at' => now(), 'error_code' => null]);
            });
        } catch (\Throwable $e) {
            DB::table('pod_events')->where('id', $this->eventId)->update(['error_code' => 'processing_requires_retry']);
            throw $e;
        }
    }
}
