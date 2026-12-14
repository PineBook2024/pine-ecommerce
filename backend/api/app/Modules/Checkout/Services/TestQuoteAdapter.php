<?php

namespace App\Modules\Checkout\Services;

use App\Modules\Checkout\Contracts\ShippingQuoteInterface;
use App\Modules\Checkout\Contracts\TaxQuoteInterface;

class TestQuoteAdapter implements ShippingQuoteInterface, TaxQuoteInterface
{
    private function guard(string $adapter): void
    {
        abort_unless(app()->environment(['local', 'testing']) && config('commerce.'.$adapter.'_adapter') === 'test', 503, 'An authorized '.$adapter.' quote service is not configured.');
    }

    public function tax(int $netMinor, string $currency, string $market): array
    {
        $this->guard('tax');
        $rate = config('commerce.test_tax_bps');
        abort_unless($rate >= 0 && $rate <= 10000, 503);

        return ['minor' => intdiv($netMinor * $rate + 5000, 10000), 'reference' => 'test-tax-v1:'.$market.':'.$rate, 'provisional' => true];
    }

    public function shipping(int $quantity, string $currency, string $market): array
    {
        $this->guard('shipping');
        $amount = config('commerce.test_shipping_minor');
        abort_unless($amount >= 0 && $amount <= 1000000, 503);

        return ['minor' => $quantity * $amount, 'reference' => 'test-shipping-v1:'.$market.':'.$amount, 'provisional' => true];
    }
}
