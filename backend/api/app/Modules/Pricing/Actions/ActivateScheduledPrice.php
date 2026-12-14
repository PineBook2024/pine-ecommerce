<?php

namespace App\Modules\Pricing\Actions;

use App\Modules\Pricing\Services\PricingService;

class ActivateScheduledPrice
{
    public function __construct(private PricingService $service) {}

    public function execute(int $id): bool
    {
        return $this->service->activate($id);
    }
}
