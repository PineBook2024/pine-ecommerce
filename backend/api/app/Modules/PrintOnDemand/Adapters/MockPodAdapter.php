<?php

namespace App\Modules\PrintOnDemand\Adapters;

use App\Modules\PrintOnDemand\Contracts\PodAdapter;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class MockPodAdapter implements PodAdapter
{
    private function guard(): void
    {
        abort_unless(app()->environment(['local', 'testing']) && config('fulfillment.mock_enabled') && config('fulfillment.pod_mode') === 'mock', 503, 'Production POD blocked: no contracted provider. Mock requires explicit local/test configuration.');
    }

    public function validateProduct(array $p): array
    {
        $this->guard();
        $s = $p['specifications'] ?? [];
        $errors = [];
        if (! in_array($s['binding'] ?? '', ['paperback', 'perfect', 'hardcover', 'casebound'], true)) {
            $errors[] = 'unsupported_binding';
        }
        if (! in_array((string) ($s['trim_width_mm'] ?? ''), ['127', '152', '156']) || ! in_array((string) ($s['trim_height_mm'] ?? ''), ['203', '229', '234'])) {
            $errors[] = 'unsupported_trim';
        }
        if (($s['page_count'] ?? 0) < 24 || ($s['page_count'] ?? 0) > 800) {
            $errors[] = 'unsupported_page_count';
        }
        if (empty($p['assets']['print']) || empty($p['assets']['print_cover'])) {
            $errors[] = 'approved_print_assets_required';
        }

        return ['ready' => $errors === [], 'errors' => $errors, 'mode' => 'mock'];
    }

    public function quote(array $p, int $quantity, array $address, string $currency): array
    {
        $this->guard();
        abort_unless(in_array($address['country'] ?? '', ['US', 'CA'], true) && in_array($currency, ['USD', 'CAD'], true), 422, 'Unsupported POD territory or currency.');
        abort_unless($this->validateProduct($p)['ready'], 409, 'POD product is not ready.');
        $input = ['product' => $p, 'quantity' => $quantity, 'country' => $address['country'], 'postal_code' => $address['postal_code'], 'currency' => $currency];
        $hash = hash('sha256', json_encode($input));

        return ['mode' => 'mock', 'provider' => 'mock', 'reference' => 'mock_quote_'.$hash, 'print_minor' => ($currency === 'USD' ? 400 : 550) * $quantity, 'shipping_minor' => ($currency === 'USD' ? 500 : 700) * $quantity, 'currency' => $currency, 'product_version' => $p['version'], 'asset_fingerprint' => $p['asset_fingerprint'], 'tax' => ['status' => 'not_a_tax_quote'], 'validity_seconds' => 900];
    }

    public function submitOrder(array $request, string $key): array
    {
        $this->guard();
        $old = $this->getOrder(null, $key);
        $hash = hash('sha256', json_encode($request));
        if ($old) {
            abort_unless(DB::table('mock_pod_requests')->where('idempotency_key', $key)->value('fingerprint') === $hash, 409, 'Provider idempotency fingerprint mismatch.');

            return $old;
        }
        if (config('fulfillment.mock_failure') === 'address_rejected') {
            return ['external_id' => 'mock_'.hash('sha256', $key), 'state' => 'rejected', 'category' => 'address_rejected', 'mode' => 'mock'];
        }
        $result = ['external_id' => 'mock_'.hash('sha256', $key), 'state' => 'accepted', 'mode' => 'mock'];
        DB::table('mock_pod_requests')->insertOrIgnore(['idempotency_key' => $key, 'external_id' => $result['external_id'], 'fingerprint' => $hash, 'response' => json_encode($result), 'created_at' => now()]);
        if (config('fulfillment.mock_failure') === 'timeout_after_accept') {
            throw new \RuntimeException('Mock timeout after durable acceptance.');
        }

        return $result;
    }

    public function getOrder(?string $id, string $key): ?array
    {
        $this->guard();
        $row = DB::table('mock_pod_requests')->where('idempotency_key', $key)->when($id !== null, fn ($q) => $q->where('external_id', $id))->first();

        return $row ? json_decode($row->response, true) : null;
    }

    public function cancelOrder(string $id, string $key): array
    {
        $this->guard();
        $old = $this->getOrder($id, $key) ?? abort(409, 'Provider outcome unknown. Reconcile first.');
        abort_unless(in_array($old['state'], ['accepted', 'cancelled'], true), 409, 'Provider cancellation cutoff passed.');
        $old['state'] = 'cancelled';
        DB::table('mock_pod_requests')->where('idempotency_key', $key)->update(['response' => json_encode($old)]);

        return $old;
    }

    public function verifyWebhook(string $raw, string $signature): void
    {
        $this->guard();
        $secret = config('fulfillment.mock_webhook_secret');
        abort_unless(is_string($secret) && strlen($secret) >= 24, 503, 'Mock webhook signing secret is not configured.');
        $parts = explode(',', $signature);
        $t = null;
        $v = null;
        foreach ($parts as $part) {
            if (str_starts_with($part, 't=')) {
                $t = substr($part, 2);
            }if (str_starts_with($part, 'v1=')) {
                $v = substr($part, 3);
            }
        }abort_unless($t && ctype_digit($t) && abs(time() - (int) $t) <= 300 && $v && hash_equals(hash_hmac('sha256', $t.'.'.$raw, $secret), $v), 400, 'Invalid or expired POD signature.');
    }

    public function mapWebhook(array $e): array
    {
        abort_unless(is_string($e['id'] ?? null) && strlen($e['id']) <= 150 && is_string($e['external_id'] ?? null) && strlen($e['external_id']) <= 150, 422, 'Invalid POD event.');

        return ['id' => $e['id'], 'external_id' => $e['external_id'], 'state' => $this->mapStatus($e['state'] ?? ''), 'occurred_at' => isset($e['occurred_at']) ? Carbon::parse($e['occurred_at'])->toIso8601String() : now()->toIso8601String(), 'carrier' => 'Mock Carrier', 'tracking' => 'MOCK-'.substr(hash('sha256', $e['external_id']), 0, 18), 'tracking_url' => null, 'mode' => 'mock'];
    }

    public function mapStatus(string $s): string
    {
        abort_unless(in_array($s, ['accepted', 'in_production', 'shipped', 'delivered', 'rejected', 'error', 'cancelled'], true), 422, 'Unsupported provider status.');

        return $s;
    }
}
