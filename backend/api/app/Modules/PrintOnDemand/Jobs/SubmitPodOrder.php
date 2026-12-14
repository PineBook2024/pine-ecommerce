<?php

namespace App\Modules\PrintOnDemand\Jobs;

use App\Modules\Orders\Services\FulfillmentService;
use App\Modules\PrintOnDemand\Services\PodService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class SubmitPodOrder implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $podId) {}

    public function backoff(): array
    {
        return [60, 120, 600];
    }

    public function handle(PodService $s): void
    {
        try {
            $s->submit($this->podId);
        } catch (\Throwable $e) {
            $p = DB::table('pod_orders')->find($this->podId);
            if ($p) {
                app(FulfillmentService::class)->exception($p->order_item_id, 'submission_review', 'Check assets, payment and provider outcome before retry.', $p->id);
            }throw $e;
        }
    }
}
