<?php

namespace App\Modules\Pricing\Actions;

use App\Modules\Pricing\Services\PricingService;
use Illuminate\Http\Request;

class ApprovePriceRevision
{
    public function __construct(private PricingService $service) {}

    public function execute(Request $request, int $id, array $data): object
    {
        return $this->service->decide($request, $id, 'approve', $data);
    }
}
