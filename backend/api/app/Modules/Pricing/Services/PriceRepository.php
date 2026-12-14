<?php

namespace App\Modules\Pricing\Services;

use App\Modules\Pricing\Contracts\PriceRepositoryInterface;
use Illuminate\Support\Facades\DB;

class PriceRepository implements PriceRepositoryInterface
{
    public function current(int $sku, string $currency): ?object
    {
        return DB::table('edition_prices')->where('sku_id', $sku)->where('currency', $currency)->where('active', true)->where('effective_from', '<=', now())->where(fn ($q) => $q->whereNull('effective_until')->orWhere('effective_until', '>', now()))->first();
    }
}
