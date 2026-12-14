<?php

namespace App\Modules\Payments\Contracts;

interface PaymentGatewayInterface
{
    public function createOrReusePaymentSession(object $session, array $snapshot, string $key): PaymentSessionResult;

    public function retrievePaymentStatus(string $reference): array;

    public function expire(string $reference): void;

    public function createRefund(string $paymentReference, int $amount, string $key): array;

    public function validateWebhookSignature(string $raw, string $signature): array;
}
