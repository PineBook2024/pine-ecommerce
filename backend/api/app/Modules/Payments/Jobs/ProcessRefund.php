<?php

namespace App\Modules\Payments\Jobs;

use App\Modules\Refunds\Services\RefundService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ProcessRefund implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $refundId) {}

    public function backoff(): array
    {
        return [10, 30, 120, 300];
    }

    public function handle(RefundService $service): void
    {
        $service->submit($this->refundId);
    }

    public function failed(?\Throwable $error): void
    {
        DB::table('refunds')->where('id', $this->refundId)->where('status', 'submitted')->update(['failure_code' => 'provider_outcome_unknown', 'updated_at' => now()]);
    }
}
