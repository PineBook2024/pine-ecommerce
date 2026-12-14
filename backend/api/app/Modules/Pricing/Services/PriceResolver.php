<?php

namespace App\Modules\Pricing\Services;

use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Pricing\Contracts\PriceRepositoryInterface;
use App\Modules\Pricing\Contracts\PriceResolverInterface;
use App\Shared\Money;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class PriceResolver implements PriceResolverInterface
{
    public function resolve(int $skuId, string $currency, string $market, ?string $coupon = null, ?int $customerId = null): array
    {
        $sku = DB::table('skus')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('editions', 'editions.id', '=', 'skus.edition_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')
            ->where('skus.id', $skuId)->where('skus.active', true)->where('sellers.status', 'approved')->whereNotIn('seller_listings.status', ['suspended', 'archived'])->whereIn('editions.status', ['approved', 'published'])->where(fn ($q) => $q->whereNotNull('seller_listings.active_revision_id')->orWhere('seller_listings.status', 'approved'))
            ->whereExists(fn ($q) => $q->selectRaw('1')->from('rights_grants')->whereColumn('seller_listing_id', 'seller_listings.id')->whereColumn('edition_id', 'editions.id')->whereColumn('format_right', 'editions.edition_format')->where('territory', $market)->where('status', 'accepted')->whereDate('valid_from', '<=', today())->where(fn ($d) => $d->whereNull('valid_until')->orWhereDate('valid_until', '>=', today())))
            ->select('skus.id', 'skus.edition_id', 'skus.listing_id', 'seller_listings.book_id', 'seller_listings.seller_id', 'editions.edition_format')->first() ?? abort(404);
        abort_unless(app(CatalogService::class)->publicQuery($market)->where('books.id', $sku->book_id)->exists(), 404);
        // Check eligibility and time on every request, even when an immutable base amount is cached.
        $price = app(PriceRepositoryInterface::class)->current($skuId, $currency);
        $result = ['sku_id' => $skuId, 'book_id' => $sku->book_id, 'edition_id' => $sku->edition_id, 'format' => $sku->edition_format, 'currency' => $currency, 'market' => $market, 'list_price' => null, 'base_price' => null, 'effective_price' => null, 'display_price' => null, 'discount_amount' => null, 'compare_at_price' => null, 'applicable_promotion_ids' => [], 'promotions_applied' => [], 'price_version' => $price?->version ?? 0, 'available_for_currency' => $price !== null, 'purchasable' => false, 'display_only' => true, 'priced_at' => now()->toIso8601String(), 'coupon_eligible' => $coupon === null ? null : false];
        if (! $price) {
            return $result;
        }
        $base = Cache::remember('pricing:'.$skuId.':'.$currency.':'.$market.':'.$price->id.':'.$price->version, 30, fn () => Money::decimal(Money::minor((string) $price->amount)));
        $evaluation = app(PromotionEvaluator::class)->evaluate($sku, $currency, Money::minor($base), $coupon, $customerId);
        $effective = Money::decimal(Money::minor($base) - $evaluation['discount_minor']);

        return [...$result, 'list_price' => $base, 'base_price' => $base, 'effective_price' => $effective, 'display_price' => $effective, 'discount_amount' => Money::decimal($evaluation['discount_minor']), 'compare_at_price' => null, 'applicable_promotion_ids' => $evaluation['ids'], 'promotions_applied' => $evaluation['ids'], 'coupon_eligible' => $evaluation['coupon_eligible'], 'price_version' => $price->version.':'.$evaluation['version']];
    }
}
