<?php

namespace App\Modules\Pricing\Actions;

use App\Modules\Pricing\Services\PricingService;
use Illuminate\Http\Request;

class SubmitPriceRevision
{
    public function __construct(private PricingService $service) {}

    public function execute(Request $request, int $id, int $version): object
    {
        return $this->service->submit($request, $id, $version);
    }
}
