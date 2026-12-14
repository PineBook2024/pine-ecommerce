<?php

namespace App\Modules\Pricing\Contracts;

interface PriceRepositoryInterface
{
    public function current(int $sku, string $currency): ?object;
}
