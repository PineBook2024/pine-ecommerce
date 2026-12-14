<?php

namespace App\Modules\Checkout\Contracts;

interface ShippingQuoteInterface
{
    public function shipping(int $quantity, string $currency, string $market): array;
}
