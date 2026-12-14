<?php

namespace App\Modules\Pricing\Jobs;

use App\Modules\Pricing\Services\PricingCacheInvalidator;
use App\Modules\Pricing\Services\PricingService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ExpirePromotions implements ShouldQueue
{
    use Queueable;

    public function handle(): void
    {
        DB::table('promotions')->where('status', 'scheduled')->whereNotNull('approved_at')->where('starts_at', '<=', now())->where('ends_at', '>', now())->orderBy('id')->chunkById(100, function ($rows) {
            foreach ($rows as $row) {
                DB::transaction(function () use ($row) {
                    $p = DB::table('promotions')->where('id', $row->id)->lockForUpdate()->first();
                    if ($p->status !== 'scheduled') {
                        return;
                    }DB::table('promotions')->where('id', $p->id)->update(['status' => 'active', 'version' => $p->version + 1, 'updated_at' => now()]);
                    app(PricingService::class)->audit('promotion.activated', ['promotion_id' => $p->id]);
                    app(PricingCacheInvalidator::class)->promotion($p->id, $p->version + 1);
                });
            }
        });
        DB::table('promotions')->whereIn('status', ['active', 'scheduled', 'paused'])->where('ends_at', '<=', now())->orderBy('id')->chunkById(100, function ($rows) {
            foreach ($rows as $row) {
                DB::transaction(function () use ($row) {
                    $p = DB::table('promotions')->where('id', $row->id)->lockForUpdate()->first();
                    if (! in_array($p->status, ['active', 'scheduled', 'paused'], true)) {
                        return;
                    }DB::table('promotions')->where('id', $p->id)->update(['status' => 'expired', 'version' => $p->version + 1, 'updated_at' => now()]);
                    app(PricingService::class)->audit('promotion.expired', ['promotion_id' => $p->id]);
                    app(PricingCacheInvalidator::class)->promotion($p->id, $p->version + 1);
                });
            }
        });
        DB::table('coupons')->where('status', 'active')->where('valid_until', '<=', now())->orderBy('id')->chunkById(100, function ($rows) {
            foreach ($rows as $coupon) {
                DB::transaction(function () use ($coupon) {
                    $updated = DB::table('coupons')->where('id', $coupon->id)->where('status', 'active')->update(['status' => 'expired', 'updated_at' => now()]);
                    if ($updated) {
                        app(PricingService::class)->audit('coupon.expired', ['coupon_id' => $coupon->id, 'promotion_id' => $coupon->promotion_id]);
                    }
                });
            }
        });
    }
}
