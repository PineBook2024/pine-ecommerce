<?php

namespace App\Modules\Orders\Jobs;

use App\Modules\Orders\Services\FulfillmentService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class FulfillOrder implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $orderId) {}

    public function backoff(): array
    {
        return [30, 120, 600];
    }

    public function handle(FulfillmentService $service): void
    {
        $service->fulfill($this->orderId);
    }
}
