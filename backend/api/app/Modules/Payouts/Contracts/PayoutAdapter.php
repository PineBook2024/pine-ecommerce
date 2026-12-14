<?php

namespace App\Modules\Payouts\Contracts;

interface PayoutAdapter
{
    public function checkPlatformEligibility(): array;

    public function createConnectedAccountSession(int $seller, string $country, string $currency): array;

    public function getCapabilities(string $account): array;

    public function createTransfer(string $account, int $amount, string $currency, string $key): array;

    public function createPayout(string $transfer, string $account, int $amount, string $currency, string $key): array;

    public function getTransfer(string $key): ?array;

    public function getPayout(string $key): ?array;

    public function verifyWebhook(string $raw, string $signature): array;

    public function listReconciliationEvents(string $currency, string $from, string $to): array;
}
