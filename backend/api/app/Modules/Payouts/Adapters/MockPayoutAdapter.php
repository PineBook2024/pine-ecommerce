<?php

namespace App\Modules\Payouts\Adapters;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Payouts\Contracts\PayoutAdapter;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;

class MockPayoutAdapter implements PayoutAdapter
{
    private function guard(): void
    {
        app(FinancePolicyService::class)->sandbox();
        abort_unless(config('finance.payout_mode') === 'mock', 503, 'Live payout eligibility and funds flow are unapproved; mock is not enabled.');
    }

    public function checkPlatformEligibility(): array
    {
        $this->guard();

        return ['eligible_for_mock' => true, 'live_eligible' => false, 'mode' => 'mock', 'countries' => ['US', 'CA'], 'settlements' => ['US' => ['USD'], 'CA' => ['CAD']], 'reason' => config('finance.live_gate')];
    }

    private function row(string $key): ?array
    {
        $r = DB::table('mock_finance_records')->where('record_key', $key)->first();

        return $r ? json_decode($r->payload, true) : null;
    }

    private function save(string $key, array $input, string $prefix, array $extra = []): array
    {
        $hash = hash('sha256', json_encode($input));
        $old = DB::table('mock_finance_records')->where('record_key', $key)->first();
        if ($old) {
            abort_unless(hash_equals($old->request_hash, $hash), 409, 'Mock provider idempotency conflict.');

            return json_decode($old->payload, true);
        }
        $d = ['id' => $prefix.substr(hash('sha256', $key), 0, 32), 'state' => 'pending', 'mode' => 'mock', ...$input, ...$extra];
        DB::table('mock_finance_records')->insertOrIgnore(['record_key' => $key, 'external_id' => $d['id'], 'request_hash' => $hash, 'payload' => json_encode($d), 'created_at' => now()]);

        return $this->row($key);
    }

    public function createConnectedAccountSession(int $seller, string $country, string $currency): array
    {
        $this->guard();
        abort_unless(($country === 'US' && $currency === 'USD') || ($country === 'CA' && $currency === 'CAD'), 422, 'Mock supports local settlement only; no cross-currency or cross-border payout is approved.');
        $d = $this->save('account:'.$seller.':'.$currency, ['seller_id' => $seller, 'country' => $country, 'currency' => $currency], 'acct_mock_', ['verified' => false, 'transfers' => false, 'payouts' => false]);

        return ['account_id' => $d['id'], 'session_id' => 'session_mock_'.bin2hex(random_bytes(12)), 'url' => null, 'mode' => 'mock', 'message' => 'Mock onboarding only. No bank or KYC data is collected. A signed provider verification event is required.'];
    }

    public function getCapabilities(string $account): array
    {
        $this->guard();
        $r = DB::table('mock_finance_records')->where('external_id', $account)->first() ?? abort(404);

        return json_decode($r->payload, true);
    }

    public function createTransfer(string $account, int $amount, string $currency, string $key): array
    {
        $this->guard();
        abort_if(config('finance.kill_switch'), 503, 'Payout kill switch is enabled.');
        $cap = $this->getCapabilities($account);
        abort_unless($cap['verified'] && $cap['transfers'] && $cap['currency'] === $currency, 409, 'Connected account cannot receive this currency.');
        $r = $this->save($key, ['account' => $account, 'amount_minor' => $amount, 'currency' => $currency], 'tr_mock_');
        if (config('finance.mock_timeout') === 'transfer') {
            throw new \RuntimeException('Mock transfer timeout after durable request.');
        }

        return $r;
    }

    public function createPayout(string $transfer, string $account, int $amount, string $currency, string $key): array
    {
        $this->guard();
        abort_if(config('finance.kill_switch'), 503, 'Payout kill switch is enabled.');
        $cap = $this->getCapabilities($account);
        abort_unless($cap['verified'] && $cap['payouts'] && $cap['currency'] === $currency, 409, 'Connected payout capability is unavailable.');
        $r = $this->save($key, ['transfer' => $transfer, 'account' => $account, 'amount_minor' => $amount, 'currency' => $currency], 'po_mock_');
        if (config('finance.mock_timeout') === 'payout') {
            throw new \RuntimeException('Mock payout timeout after durable request.');
        }

        return $r;
    }

    public function getTransfer(string $key): ?array
    {
        $this->guard();

        return $this->row($key);
    }

    public function getPayout(string $key): ?array
    {
        $this->guard();

        return $this->row($key);
    }

    public function verifyWebhook(string $raw, string $signature): array
    {
        $this->guard();
        $secret = config('finance.mock_secret');
        abort_unless(is_string($secret) && strlen($secret) >= 24, 503, 'Mock payout webhook secret is missing.');
        $t = null;
        $v = null;
        foreach (explode(',', $signature) as $p) {
            if (str_starts_with($p, 't=')) {
                $t = substr($p, 2);
            }if (str_starts_with($p, 'v1=')) {
                $v = substr($p, 3);
            }
        }abort_unless($t && ctype_digit($t) && abs(time() - (int) $t) <= 300 && $v && hash_equals(hash_hmac('sha256', $t.'.'.$raw, $secret), $v), 403, 'Invalid payout signature or timestamp.');
        $d = json_decode($raw, true);
        abort_unless(is_array($d), 422);
        validator($d, ['event_id' => 'required|string|max:150', 'type' => 'required|in:account.updated,transfer.paid,transfer.failed,transfer.returned,payout.paid,payout.failed,payout.returned', 'reference' => 'required|string|max:150', 'amount_minor' => 'required_unless:type,account.updated|integer|min:0|max:100000000', 'currency' => 'required|in:USD,CAD', 'account' => 'required|string|max:150', 'verified' => 'required_if:type,account.updated|boolean', 'country' => 'required_if:type,account.updated|in:US,CA'])->validate();

        return [...$d, 'status' => 'finance', 'mode' => 'mock', 'event_id' => $d['event_id']];
    }

    public function listReconciliationEvents(string $currency, string $from, string $to): array
    {
        $this->guard();

        return DB::table('mock_finance_records')->where('external_id', 'like', 'po_mock_%')->whereBetween('created_at', [$from.' 00:00:00', $to.' 23:59:59'])->get()->map(fn ($r) => json_decode($r->payload, true))->filter(fn ($d) => $d['currency'] === $currency)->map(fn ($d) => ['external_reference' => $d['id'], 'kind' => 'payout', 'amount' => Money::decimal($d['amount_minor']), 'currency' => $currency])->values()->all();
    }
}
