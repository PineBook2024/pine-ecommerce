<?php

namespace App\Modules\Payments\Adapters;

use App\Modules\Payments\Contracts\PaymentEventNormalizer;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payments\Contracts\PaymentSessionResult;
use App\Shared\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

class StripeSandboxGateway implements PaymentEventNormalizer, PaymentGatewayInterface
{
    private function client(): PendingRequest
    {
        $key = config('commerce.stripe_secret');
        abort_unless(app()->environment(['local', 'testing']) && config('commerce.enabled') && is_string($key) && preg_match('/^(sk|rk)_test_/', $key), 503, 'Stripe sandbox credentials are not configured. Live keys are refused.');

        return Http::baseUrl('https://api.stripe.com/v1')->withToken($key)->withHeaders(['Stripe-Version' => config('commerce.stripe_api_version')])->asForm()->timeout(20)->connectTimeout(5);
    }

    private function checked(array $data): array
    {
        abort_if(($data['livemode'] ?? false) === true, 503, 'Live provider objects are refused.');

        return $data;
    }

    public function createOrReusePaymentSession(object $session, array $snapshot, string $key): PaymentSessionResult
    {
        $return = config('commerce.return_url');
        $url = parse_url($return);
        abort_unless(isset($url['host']) && in_array($url['scheme'] ?? '', ['http', 'https'], true) && ! isset($url['user'],$url['pass']) && ! isset($url['fragment']), 503, 'Configure the server-owned checkout return URL.');
        $separator = str_contains($return, '?') ? '&' : '?';
        $d = $this->checked($this->client()->withHeaders(['Idempotency-Key' => $key])->post('/checkout/sessions', ['mode' => 'payment', 'payment_method_types' => ['card'], 'client_reference_id' => $session->id, 'metadata' => ['checkout_session_id' => $session->id], 'payment_intent_data' => ['metadata' => ['checkout_session_id' => $session->id]], 'success_url' => $return.$separator.'session_id='.$session->id, 'cancel_url' => $return.$separator.'session_id='.$session->id, 'expires_at' => CarbonImmutable::parse($session->expires_at)->timestamp, 'line_items' => [['quantity' => 1, 'price_data' => ['currency' => strtolower($session->currency), 'unit_amount' => Money::minor($snapshot['total']), 'product_data' => ['name' => 'Book Marketplace sandbox order']]]]])->throw()->json());
        abort_unless(str_starts_with($d['id'] ?? '', 'cs_test_') && parse_url($d['url'] ?? '', PHP_URL_HOST) === 'checkout.stripe.com' && parse_url($d['url'] ?? '', PHP_URL_SCHEME) === 'https', 503, 'Unexpected provider session response.');

        return new PaymentSessionResult($d['id'], $d['url'], $d['status'], $d['expires_at']);
    }

    public function retrievePaymentStatus(string $reference): array
    {
        $d = $this->checked($this->client()->get('/checkout/sessions/'.rawurlencode($reference))->throw()->json());

        return ['reference' => $d['id'], 'session_id' => $d['client_reference_id'] ?? $d['metadata']['checkout_session_id'] ?? null, 'status' => ($d['payment_status'] ?? '') === 'paid' || (($d['payment_status'] ?? '') === 'no_payment_required' && ($d['amount_total'] ?? -1) === 0) ? 'succeeded' : (($d['status'] ?? '') === 'expired' ? 'expired' : 'pending'), 'amount_minor' => $d['amount_total'] ?? null, 'currency' => strtoupper($d['currency'] ?? ''), 'intent_id' => is_string($d['payment_intent'] ?? null) ? $d['payment_intent'] : null];
    }

    public function expire(string $reference): void
    {
        $this->checked($this->client()->post('/checkout/sessions/'.rawurlencode($reference).'/expire')->throw()->json());
    }

    public function createRefund(string $paymentReference, int $amount, string $key): array
    {
        $d = $this->checked($this->client()->withHeaders(['Idempotency-Key' => $key])->post('/refunds', ['payment_intent' => $paymentReference, 'amount' => $amount])->throw()->json());

        return ['reference' => $d['id'], 'status' => $d['status'], 'amount_minor' => $d['amount'], 'payment_reference' => is_string($d['payment_intent'] ?? null) ? $d['payment_intent'] : null, 'currency' => strtoupper($d['currency'])];
    }

    public function validateWebhookSignature(string $raw, string $signature): array
    {
        $secret = config('commerce.stripe_webhook_secret');
        abort_unless(app()->environment(['local', 'testing']) && config('commerce.enabled') && is_string($secret) && str_starts_with($secret, 'whsec_'), 503, 'Sandbox webhook is not configured.');
        $timestamp = null;
        $signatures = [];
        foreach (explode(',', $signature) as $part) {
            $pair = explode('=', trim($part), 2);
            if (count($pair) !== 2) {
                continue;
            }if ($pair[0] === 't') {
                $timestamp = $pair[1];
            }if ($pair[0] === 'v1') {
                $signatures[] = $pair[1];
            }
        }abort_unless(ctype_digit((string) $timestamp) && abs(time() - (int) $timestamp) <= 300, 403, 'Invalid webhook timestamp.');
        $expected = hash_hmac('sha256', $timestamp.'.'.$raw, $secret);
        abort_unless(collect($signatures)->contains(fn ($s) => hash_equals($expected, $s)), 403, 'Invalid webhook signature.');
        try {
            $event = json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            abort(400, 'Malformed webhook JSON.');
        }$this->checked($event);

        return $this->normalizeProviderEvent($event);
    }

    public function normalizeProviderEvent(array $event): array
    {
        $o = $event['data']['object'] ?? [];
        $type = $event['type'] ?? '';
        $status = match ($type) {
            'checkout.session.completed' => in_array($o['payment_status'] ?? '', ['paid', 'no_payment_required'], true) ? 'succeeded' : 'pending','checkout.session.async_payment_succeeded' => 'succeeded','checkout.session.async_payment_failed' => 'failed','checkout.session.expired' => 'expired','refund.updated','refund.created','refund.failed' => 'refund','charge.dispute.created' => 'dispute','charge.dispute.updated','charge.dispute.closed' => 'finance',default => 'unknown'
        };
        abort_unless(is_string($event['id'] ?? null) && strlen($event['id']) <= 200, 422, 'Invalid provider event ID.');

        $extra = [];
        if (str_starts_with($type, 'charge.dispute.')) {
            $extra['finance_dispute'] = ['reference' => $o['id'] ?? null, 'intent_id' => $o['payment_intent'] ?? null, 'amount_minor' => $o['amount'] ?? null, 'currency' => strtoupper($o['currency'] ?? ''), 'reason' => $o['reason'] ?? 'provider_dispute', 'deadline' => $o['evidence_details']['due_by'] ?? null, 'outcome' => in_array($o['status'] ?? '', ['won', 'lost'], true) ? $o['status'] : null];
        }

        return [...$extra, 'event_id' => $event['id'], 'type' => $type, 'status' => $status, 'reference' => $o['id'] ?? null, 'session_id' => $o['client_reference_id'] ?? $o['metadata']['checkout_session_id'] ?? null, 'amount_minor' => $status === 'refund' ? ($o['amount'] ?? null) : ($o['amount_total'] ?? null), 'currency' => strtoupper($o['currency'] ?? ''), 'intent_id' => is_string($o['payment_intent'] ?? null) ? $o['payment_intent'] : null, 'refund_status' => $status === 'refund' ? ($o['status'] ?? 'pending') : null];
    }
}
