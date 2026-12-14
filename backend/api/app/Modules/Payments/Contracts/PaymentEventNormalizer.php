<?php

namespace App\Modules\Payments\Contracts;

interface PaymentEventNormalizer
{
    public function normalizeProviderEvent(array $event): array;
}
