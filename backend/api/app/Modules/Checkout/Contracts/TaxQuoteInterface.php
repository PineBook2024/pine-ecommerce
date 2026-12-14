<?php

namespace App\Modules\Checkout\Contracts;

interface TaxQuoteInterface
{
    public function tax(int $netMinor, string $currency, string $market): array;
}
