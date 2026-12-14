<?php

namespace App\Modules\Pricing\Services;

use App\Modules\Pricing\Models\Promotion;
use App\Shared\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class PromotionService
{
    public function rules(): array
    {
        return ['name' => 'required|string|max:160', 'discount_type' => 'required|in:percent_off,fixed_amount_off', 'discount_value' => ['required', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'currency' => 'nullable|in:USD,CAD', 'min_price' => ['nullable', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'max_discount' => ['nullable', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'starts_at' => ['required', 'date', 'regex:/(?:Z|[+-]\d{2}:\d{2})$/'], 'ends_at' => ['required', 'date', 'after:starts_at', 'regex:/(?:Z|[+-]\d{2}:\d{2})$/'], 'priority' => 'sometimes|integer|between:0,1000', 'stacking_rule' => 'sometimes|in:none,stack', 'max_uses' => 'nullable|integer|min:1|max:1000000', 'per_customer_limit' => 'nullable|integer|min:1|max:1000000', 'targets' => 'required|array|min:1|max:100', 'targets.*.target_type' => 'required|in:sku,book,category,seller', 'targets.*.target_id' => 'required|integer|min:1', 'coupon_code' => 'nullable|string|regex:/^[A-Za-z0-9_-]{3,50}$/D', 'coupon_status' => 'sometimes|in:active,disabled', 'version' => 'sometimes|integer|min:1'];
    }

    public function targets(array $targets, ?int $seller): void
    {
        foreach ($targets as $target) {
            $id = $target['target_id'];
            $valid = match ($target['target_type']) {
                'sku' => DB::table('skus')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->where('skus.id', $id)->when($seller, fn ($q) => $q->where('seller_id', $seller))->exists(),
                'book' => DB::table('seller_listings')->where('book_id', $id)->when($seller, fn ($q) => $q->where('seller_id', $seller))->exists(),
                'seller' => DB::table('sellers')->where('id', $id)->when($seller, fn ($q) => $q->where('id', $seller))->exists(),
                'category' => DB::table('categories')->where('id', $id)->where('active', true)->exists(),default => false
            };
            abort_unless($valid, 404, 'Promotion target is unavailable.');
        }
    }

    public function save(Request $request, ?int $id, bool $admin): object
    {
        $data = $request->validate($this->rules());
        if (($data['discount_type'] === 'fixed_amount_off' || isset($data['min_price']) || isset($data['max_discount'])) && empty($data['currency'])) {
            throw ValidationException::withMessages(['currency' => ['A fixed discount requires USD or CAD.']]);
        }
        $minor = Money::minor($data['discount_value']);
        if (($data['discount_type'] === 'fixed_amount_off' && $minor < 1) || ($data['discount_type'] === 'percent_off' && $minor > 10000)) {
            throw ValidationException::withMessages(['discount_value' => ['Use a positive amount or percentage up to 100.']]);
        }
        abort_if(($data['stacking_rule'] ?? 'none') === 'stack' && ! $admin, 403, 'Only administrators can explicitly enable stacking.');

        return DB::transaction(function () use ($request, $id, $admin, $data, $minor) {
            $seller = $admin ? null : $request->attributes->get('seller')->id;
            if ($id) {
                $p = DB::table('promotions')->where('id', $id)->when(! $admin, fn ($q) => $q->where('seller_id', $seller)->where('owner_type', 'seller'))->lockForUpdate()->first() ?? abort(404);
                abort_unless(isset($data['version']) && $p->version === (int) $data['version'], 409, 'Promotion is stale.');
                abort_unless(in_array($p->status, ['draft', 'paused'], true), 422, 'Pause the promotion before editing.');
                $seller = $p->seller_id;
                Gate::forUser($request->user())->authorize('update', Promotion::findOrFail($id));
            }
            $this->targets($data['targets'], $seller);
            $values = ['name' => trim(strip_tags($data['name'])), 'discount_type' => $data['discount_type'], 'discount_value' => Money::decimal($minor), 'currency' => $data['currency'] ?? null, 'min_price' => $data['min_price'] ?? null, 'max_discount' => $data['max_discount'] ?? null, 'starts_at' => CarbonImmutable::parse($data['starts_at'])->utc(), 'ends_at' => CarbonImmutable::parse($data['ends_at'])->utc(), 'priority' => $data['priority'] ?? 0, 'stacking_rule' => $data['stacking_rule'] ?? 'none', 'max_uses' => $data['max_uses'] ?? null, 'per_customer_limit' => $data['per_customer_limit'] ?? null, 'status' => 'draft', 'approved_by' => null, 'approved_at' => null, 'version' => isset($p) ? $p->version + 1 : 1, 'updated_at' => now()];
            if ($id) {
                DB::table('promotions')->where('id', $id)->update($values);
                DB::table('promotion_targets')->where('promotion_id', $id)->delete();
            } else {
                $id = DB::table('promotions')->insertGetId([...$values, 'owner_type' => $admin ? 'platform' : 'seller', 'seller_id' => $seller, 'created_by' => $request->user()->id, 'created_at' => now()]);
            }
            foreach (collect($data['targets'])->unique(fn ($t) => $t['target_type'].':'.$t['target_id']) as $t) {
                DB::table('promotion_targets')->insert(['promotion_id' => $id, ...$t]);
            }
            if (! empty($data['coupon_code'])) {
                $code = strtoupper(trim($data['coupon_code']));
                $existing = DB::table('coupons')->where('promotion_id', $id)->first();
                $coupon = ['code' => $code, 'normalized_code' => $code, 'currency' => $data['currency'] ?? 'USD', 'amount' => '0.00', 'max_redemptions' => $data['max_uses'] ?? 1000000, 'per_customer_limit' => $data['per_customer_limit'] ?? null, 'expires_at' => $values['ends_at'], 'active' => false, 'status' => $data['coupon_status'] ?? 'active', 'valid_from' => $values['starts_at'], 'valid_until' => $values['ends_at'], 'updated_at' => now()];
                if ($existing) {
                    DB::table('coupons')->where('id', $existing->id)->update($coupon);
                } else {
                    DB::table('coupons')->insert([...$coupon, 'promotion_id' => $id, 'created_at' => now()]);
                }
            } else {
                DB::table('coupons')->where('promotion_id', $id)->delete();
            }
            app(PricingService::class)->audit('promotion.saved', ['promotion_id' => $id, 'version' => $values['version']]);
            app(PricingCacheInvalidator::class)->promotion($id, $values['version']);

            return $this->detail($id);
        });
    }

    public function detail(int $id): object
    {
        $p = DB::table('promotions')->find($id) ?? abort(404);
        $p->targets = DB::table('promotion_targets')->where('promotion_id', $id)->get();
        $p->coupon = DB::table('coupons')->where('promotion_id', $id)->first(['normalized_code', 'status', 'valid_from', 'valid_until']);

        return $p;
    }

    public function transition(Request $request, int $id, string $action, bool $admin): object
    {
        $data = $request->validate(['version' => 'required|integer|min:1', 'reason' => 'required|string|min:5|max:2000']);

        return DB::transaction(function () use ($request, $id, $action, $admin, $data) {
            $p = DB::table('promotions')->where('id', $id)->when(! $admin, fn ($q) => $q->where('seller_id', $request->attributes->get('seller')->id)->where('owner_type', 'seller'))->lockForUpdate()->first() ?? abort(404);
            if ($action === 'approve' && $p->approved_at && $p->approved_by === $request->user()->id && in_array($p->status, ['scheduled', 'active'], true)) {
                return $this->detail($id);
            }
            abort_unless($p->version === (int) $data['version'], 409, 'Promotion is stale.');
            if ($action === 'approve') {
                abort_unless($admin && $p->status === 'draft', 422, 'Only a draft may be approved.');
                abort_if($p->created_by === $request->user()->id || ($p->seller_id && DB::table('seller_members')->where('seller_id', $p->seller_id)->where('user_id', $request->user()->id)->exists()), 403, 'Independent reviewer required.');
                abort_unless(CarbonImmutable::parse($p->ends_at)->isFuture(), 422, 'Promotion has expired.');
                $this->targets(DB::table('promotion_targets')->where('promotion_id', $id)->get(['target_type', 'target_id'])->map(fn ($t) => (array) $t)->all(), $p->seller_id);
                $updates = ['status' => CarbonImmutable::parse($p->starts_at)->isFuture() ? 'scheduled' : 'active', 'approved_by' => $request->user()->id, 'approved_at' => now()];
            } else {
                abort_unless(in_array($action, ['pause', 'cancel'], true) && ! in_array($p->status, ['expired', 'cancelled'], true), 422, 'Invalid promotion transition.');
                $updates = ['status' => $action === 'pause' ? 'paused' : 'cancelled'];
            }
            DB::table('promotions')->where('id', $id)->update([...$updates, 'version' => $p->version + 1, 'updated_at' => now()]);
            app(PricingService::class)->audit('promotion.'.$action, ['promotion_id' => $id, 'reason' => $data['reason']]);
            app(PricingCacheInvalidator::class)->promotion($id, $p->version + 1);

            return $this->detail($id);
        });
    }
}
