<?php

namespace App\Modules\FinancialLedger\Services;

use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class FinancePolicyService
{
    public function lock(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::select('SELECT pg_advisory_xact_lock(700070)');
        }
    }

    public function enabled(): bool
    {
        return (bool) config('finance.enabled') && app()->environment(['local', 'testing']);
    }

    public function sandbox(): void
    {
        abort_unless($this->enabled() && ! config('finance.live_enabled'), 503, 'Finance sandbox is disabled; live payouts are blocked.');
    }

    public function active(): ?object
    {
        return DB::table('finance_policy_versions')->where('state', 'approved')->orderByDesc('id')->first();
    }

    public function create(Request $r): object
    {
        $d = $r->validate(['digital_hold_days' => 'required|integer|min:0|max:365', 'physical_hold_days' => 'required|integer|min:0|max:365', 'reserve_bps' => 'required|integer|min:0|max:10000', 'reserve_days' => 'required|integer|min:0|max:730', 'minimum_minor' => 'required|integer|min:1|max:100000000', 'daily_limit_minor' => 'required|integer|min:1|max:100000000', 'daily_count_limit' => 'required|integer|min:1|max:100', 'fee_payer' => 'required|in:platform,seller', 'pod_payer' => 'required|in:platform,seller']);
        $d['tax_owner'] = 'platform';
        $d['shipping_owner'] = 'platform';
        $d['refund_commission'] = 'proportional';
        $d['negative_balance'] = 'debt_offset';
        $d['mode'] = 'sandbox';
        $id = DB::table('finance_policy_versions')->insertGetId(['rules' => json_encode($d), 'created_by' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record('finance.policy_drafted', 'finance_policy:'.$id);

        return DB::table('finance_policy_versions')->find($id);
    }

    public function approve(int $id, int $actor): object
    {
        return DB::transaction(function () use ($id, $actor) {
            $p = DB::table('finance_policy_versions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($p->state === 'approved') {
                return $p;
            }abort_if($p->created_by === $actor, 403, 'A different finance approver is required.');
            DB::table('finance_policy_versions')->where('id', $id)->update(['state' => 'approved', 'approved_by' => $actor, 'approved_at' => now(), 'updated_at' => now()]);
            Audit::record('finance.policy_approved', 'finance_policy:'.$id);

            return DB::table('finance_policy_versions')->find($id);
        });
    }

    public function exception(string $key, string $currency, string $category, string $action, ?int $seller = null): void
    {
        DB::table('finance_exceptions')->insertOrIgnore(['dedupe_key' => $key, 'seller_id' => $seller, 'currency' => $currency, 'category' => $category, 'next_action' => $action, 'created_at' => now(), 'updated_at' => now()]);
    }
}
