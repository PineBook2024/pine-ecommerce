<?php

namespace App\Modules\Pricing\Events;

class PricePublished
{
    public function __construct(public int $skuId, public int $bookId, public string $currency, public int $version, public string $approvedAt) {}
}
