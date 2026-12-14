<?php

namespace App\Modules\Pricing\Actions;

use App\Modules\Pricing\Contracts\PriceResolverInterface;

class CalculateDisplayPrice
{
    public function __construct(private PriceResolverInterface $resolver) {}

    public function execute(int $sku, string $currency, string $market, ?string $coupon = null, ?int $customerId = null): array
    {
        return $this->resolver->resolve($sku, $currency, $market, $coupon, $customerId);
    }
}
