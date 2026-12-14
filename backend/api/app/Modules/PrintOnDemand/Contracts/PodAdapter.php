<?php

namespace App\Modules\PrintOnDemand\Contracts;

interface PodAdapter
{
    public function validateProduct(array $product): array;

    public function quote(array $product, int $quantity, array $address, string $currency): array;

    public function submitOrder(array $request, string $key): array;

    public function getOrder(?string $externalId, string $key): ?array;

    public function cancelOrder(string $externalId, string $key): array;

    public function verifyWebhook(string $raw, string $signature): void;

    public function mapWebhook(array $event): array;

    public function mapStatus(string $status): string;
}
