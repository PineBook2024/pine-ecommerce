<?php

namespace App\Modules\PrintOnDemand\Jobs;

use App\Modules\PrintOnDemand\Services\PodService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class ValidatePodProduct implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function __construct(public int $skuId) {}

    public function handle(PodService $s): void
    {
        $s->validate($this->skuId);
    }
}
