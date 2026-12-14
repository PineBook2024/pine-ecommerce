<?php

namespace App\Modules\Pricing\Resources;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PublicPriceResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return $this->resource;
    }

    public function withResponse(Request $request, JsonResponse $response): void
    {
        $response->headers->set('Cache-Control', 'no-store, private');
        $response->headers->set('X-Price-Version', (string) $this->resource['price_version']);
    }
}
