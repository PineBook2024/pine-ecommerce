<?php

namespace App\Modules\Pricing\Resources;

use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PriceRevisionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $data = (array) $this->resource;
        foreach (['old_amount', 'proposed_amount', 'compare_at_amount'] as $key) {
            if (isset($data[$key])) {
                $data[$key] = Money::decimal(Money::minor((string) $data[$key]));
            }
        }

        return $data;
    }
}
