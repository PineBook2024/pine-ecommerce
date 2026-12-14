<?php

namespace App\Modules\Pricing\Contracts;

interface PriceResolverInterface
{
    public function resolve(int $skuId, string $currency, string $market, ?string $coupon = null, ?int $customerId = null): array;
}
