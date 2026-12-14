<?php

namespace App\Modules\Commissions\Services;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class CommissionService
{
    public function create(Request $r): object
    {
        $d = $r->validate(['seller_id' => 'nullable|integer|exists:sellers,id', 'edition_format' => 'nullable|in:epub,pdf,audiobook,paperback,hardcover', 'commission_type' => 'required|in:percent,fixed', 'rate_or_amount' => 'required|regex:/^\d{1,6}(\.\d{1,2})?$/', 'currency' => 'nullable|in:USD,CAD', 'minimum' => 'nullable|regex:/^\d{1,6}(\.\d{1,2})?$/', 'maximum' => 'nullable|regex:/^\d{1,6}(\.\d{1,2})?$/', 'start_at' => 'required|date', 'end_at' => 'nullable|date|after:start_at']);
        abort_if($d['commission_type'] === 'percent' && ((int) $d['rate_or_amount'] > 10000 || str_contains((string) $d['rate_or_amount'], '.') && Money::minor((string) $d['rate_or_amount']) % 100 !== 0), 422, 'Percent rules use integer basis points, 0 to 10000.');
        abort_unless($d['commission_type'] === 'percent' || ! empty($d['currency']), 422, 'Fixed commissions require an explicit currency.');
        abort_if(isset($d['minimum'],$d['maximum']) && Money::minor($d['minimum']) > Money::minor($d['maximum']), 422, 'Minimum exceeds maximum.');
        $d['basis'] = 'net_merchandise_ex_tax_shipping';
        $d['start_at'] = Carbon::parse($d['start_at'])->utc();
        if (! empty($d['end_at'])) {
            $d['end_at'] = Carbon::parse($d['end_at'])->utc();
        }
        $id = DB::table('commission_rule_versions')->insertGetId([...$d, 'created_by' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record('commission.drafted', 'commission_rule:'.$id);

        return DB::table('commission_rule_versions')->find($id);
    }

    public function approve(int $id, int $actor): object
    {
        return DB::transaction(function () use ($id, $actor) {
            app(FinancePolicyService::class)->lock();
            $rule = DB::table('commission_rule_versions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($rule->state === 'approved') {
                return $rule;
            }abort_if($rule->created_by === $actor, 403, 'A different finance approver is required.');
            $conflict = DB::table('commission_rule_versions')->where('state', 'approved')->where('seller_id', $rule->seller_id)->where('edition_format', $rule->edition_format)->where('currency', $rule->currency)->where(fn ($q) => $q->whereNull('end_at')->orWhere('end_at', '>', $rule->start_at))->when($rule->end_at, fn ($q) => $q->where('start_at', '<', $rule->end_at))->exists();
            abort_if($conflict, 409, 'An approved rule overlaps this scope and effective window. Create a nonoverlapping version.');
            DB::table('commission_rule_versions')->where('id', $id)->update(['state' => 'approved', 'approved_by' => $actor, 'approved_at' => now(), 'updated_at' => now()]);
            Audit::record('commission.approved', 'commission_rule:'.$id);

            return DB::table('commission_rule_versions')->find($id);
        });
    }

    public function snapshot(array $line, string $currency): array
    {
        if (! app(FinancePolicyService::class)->enabled()) {
            return ['state' => 'disabled'];
        }
        $policy = app(FinancePolicyService::class)->active();
        $rule = DB::table('commission_rule_versions')->where('state', 'approved')->where('start_at', '<=', now())->where(fn ($q) => $q->whereNull('end_at')->orWhere('end_at', '>', now()))->where(fn ($q) => $q->whereNull('seller_id')->orWhere('seller_id', $line['seller_id']))->where(fn ($q) => $q->whereNull('edition_format')->orWhere('edition_format', $line['format']))->where(fn ($q) => $q->whereNull('currency')->orWhere('currency', $currency))->orderByRaw('CASE WHEN seller_id IS NULL THEN 0 ELSE 1 END DESC')->orderByRaw('CASE WHEN edition_format IS NULL THEN 0 ELSE 1 END DESC')->orderByRaw('CASE WHEN currency IS NULL THEN 0 ELSE 1 END DESC')->orderByDesc('id')->first();
        if (! $policy || ! $rule) {
            return ['state' => 'blocked_policy', 'reason' => 'Approved financial policy and commission rule required.'];
        }
        $basis = Money::minor($line['unit_price']) * $line['quantity'] - Money::minor($line['discounts']);
        $amount = $rule->commission_type === 'percent' ? intdiv($basis * (int) $rule->rate_or_amount + 5000, 10000) : Money::minor((string) $rule->rate_or_amount) * $line['quantity'];
        if ($rule->minimum !== null) {
            $amount = max($amount, Money::minor((string) $rule->minimum));
        }if ($rule->maximum !== null) {
            $amount = min($amount, Money::minor((string) $rule->maximum));
        }$amount = min($basis, $amount);

        return ['state' => 'approved', 'rule_version_id' => $rule->id, 'policy_version_id' => $policy->id, 'basis_amount' => Money::decimal($basis), 'commission_amount' => Money::decimal($amount), 'seller_proceeds' => Money::decimal($basis - $amount), 'currency' => $currency, 'rule' => ['type' => $rule->commission_type, 'rate_or_amount' => (string) $rule->rate_or_amount, 'basis' => $rule->basis, 'quantity' => $line['quantity'], 'rounding' => 'half_up_minor_units'], 'policy' => json_decode($policy->rules, true), 'tax_owner' => 'platform', 'shipping_owner' => 'platform', 'actual_costs_required' => true];
    }
}
