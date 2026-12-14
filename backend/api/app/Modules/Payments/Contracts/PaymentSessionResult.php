<?php

namespace App\Modules\Payments\Contracts;

class PaymentSessionResult
{
    public function __construct(public string $reference, public string $hostedUrl, public string $status, public int $expiresAt) {}
}
