<?php

namespace App\Modules\Payments\Adapters;

use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payments\Contracts\PaymentSessionResult;
use App\Shared\Money;

class FakePaymentGateway implements PaymentGatewayInterface
{
    public array $sessions = [];

    public array $refunds = [];

    public bool $fail = false;

    private function guard(): void
    {
        abort_unless(app()->environment('testing'), 503, 'The fake gateway is test-only.');
        if ($this->fail) {
            throw new \RuntimeException('Simulated provider outage');
        }
    }

    public function createOrReusePaymentSession(object $session, array $snapshot, string $key): PaymentSessionResult
    {
        $this->guard();
        $ref = 'cs_test_'.str_replace('-', '', $session->id);
        $this->sessions[$ref] ??= ['reference' => $ref, 'session_id' => $session->id, 'status' => 'pending', 'amount_minor' => Money::minor($snapshot['total']), 'currency' => $session->currency, 'intent_id' => 'pi_test_'.$session->id];

        return new PaymentSessionResult($ref, 'https://checkout.stripe.com/c/pay/'.$ref, 'open', now()->addMinutes(31)->timestamp);
    }

    public function retrievePaymentStatus(string $reference): array
    {
        $this->guard();

        return $this->sessions[$reference] ?? throw new \RuntimeException('Unknown session');
    }

    public function expire(string $reference): void
    {
        $this->guard();
        $this->sessions[$reference]['status'] = 'expired';
    }

    public function createRefund(string $paymentReference, int $amount, string $key): array
    {
        $this->guard();

        return $this->refunds[$key] ??= ['reference' => 're_test_'.hash('sha256', $key), 'status' => 'succeeded', 'amount_minor' => $amount, 'payment_reference' => $paymentReference, 'currency' => collect($this->sessions)->firstWhere('intent_id', $paymentReference)['currency'] ?? 'USD'];
    }

    public function validateWebhookSignature(string $raw, string $signature): array
    {
        $this->guard();
        abort_unless(hash_equals(hash_hmac('sha256', $raw, 'test-only'), $signature), 403);

        return json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    }
}
