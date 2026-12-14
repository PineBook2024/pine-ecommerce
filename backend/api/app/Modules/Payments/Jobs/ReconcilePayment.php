<?php

namespace App\Modules\Payments\Jobs;

use App\Modules\Payments\Services\PaymentService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class ReconcilePayment implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $paymentId) {}

    public function handle(PaymentService $service): void
    {
        $service->reconcile($this->paymentId);
    }
}
