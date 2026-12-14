<?php

namespace App\Modules\Pricing\Services;

use App\Shared\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class PromotionEvaluator
{
    public function evaluate(object $sku, string $currency, int $base, ?string $code, ?int $customerId = null): array
    {
        $coupon = null;
        if ($code !== null) {
            $coupon = DB::table('coupons')->where('normalized_code', strtoupper(trim($code)))->where('status', 'active')->where('valid_from', '<=', now())->where('valid_until', '>', now())->first();
        }
        $promotions = DB::table('promotions')->whereNotNull('approved_at')->whereIn('status', ['active', 'scheduled'])->where('starts_at', '<=', now())->where('ends_at', '>', now())->where(fn ($q) => $q->whereNull('currency')->orWhere('currency', $currency))->orderByDesc('priority')->orderBy('id')->get();
        $discount = 0;
        $ids = [];
        $versions = [];
        $couponEligible = $code === null ? null : false;
        foreach ($promotions as $p) {
            if ($p->owner_type === 'seller' && $p->seller_id !== $sku->seller_id) {
                continue;
            }
            $commerce = Schema::hasTable('promotion_redemptions');
            $usage = $commerce ? DB::table('promotion_redemptions')->where('promotion_id', $p->id) : DB::table('coupon_redemptions')->join('coupons', 'coupons.id', '=', 'coupon_redemptions.coupon_id')->where('coupons.promotion_id', $p->id);
            if ($p->max_uses !== null && (clone $usage)->count() >= $p->max_uses) {
                continue;
            }
            if ($p->per_customer_limit !== null && (! $customerId || (clone $usage)->where($commerce ? 'customer_id' : 'user_id', $customerId)->count() >= $p->per_customer_limit)) {
                continue;
            }
            $requiredCoupon = DB::table('coupons')->where('promotion_id', $p->id)->exists();
            if ($requiredCoupon && (! $coupon || $coupon->promotion_id !== $p->id || $coupon->redeemed >= $coupon->max_redemptions || ($coupon->per_customer_limit !== null && (! $customerId || DB::table('coupon_redemptions')->where('coupon_id', $coupon->id)->where('user_id', $customerId)->count() >= $coupon->per_customer_limit)))) {
                continue;
            }
            $matches = false;
            foreach (DB::table('promotion_targets')->where('promotion_id', $p->id)->get() as $target) {
                $matches = $matches || match ($target->target_type) {
                    'sku' => $target->target_id === $sku->id,'book' => $target->target_id === $sku->book_id,'seller' => $target->target_id === $sku->seller_id,'category' => DB::table('book_categories')->where('book_id', $sku->book_id)->where('category_id', $target->target_id)->exists(),default => false
                };
            }
            if (! $matches || ($p->min_price !== null && $base < Money::minor((string) $p->min_price))) {
                continue;
            }
            if ($ids && $p->stacking_rule !== 'stack') {
                continue;
            }
            $remaining = $base - $discount;
            $off = $p->discount_type === 'percent_off' ? intdiv($remaining * Money::minor((string) $p->discount_value) + 5000, 10000) : Money::minor((string) $p->discount_value);
            if ($p->max_discount !== null) {
                $off = min($off, Money::minor((string) $p->max_discount));
            }
            $off = min($off, $remaining);
            $discount += $off;
            $ids[] = $p->id;
            $versions[] = $p->id.'.'.$p->version;
            if ($requiredCoupon) {
                $couponEligible = true;
            }
            if ($p->stacking_rule === 'none' || $remaining === $off) {
                break;
            }
        }

        return ['discount_minor' => $discount, 'ids' => $ids, 'version' => implode('-', $versions) ?: 'base', 'coupon_eligible' => $couponEligible];
    }
}
