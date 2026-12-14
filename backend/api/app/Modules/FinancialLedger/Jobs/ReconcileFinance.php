<?php

namespace App\Modules\FinancialLedger\Jobs;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Payouts\Jobs\ExecutePayout;
use App\Modules\Payouts\Services\PayoutService;
use App\Modules\Reconciliation\Services\ReconciliationService;
use App\Modules\SellerBalances\Services\BalanceService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ReconcileFinance implements ShouldQueue
{
    use Queueable;

    public function handle(): void
    {
        if (! app(FinancePolicyService::class)->enabled()) {
            return;
        }
        DB::table('financial_events as e')->whereNotExists(fn ($q) => $q->selectRaw('1')->from('finance_event_postings as p')->whereColumn('p.financial_event_id', 'e.id')->where('status', 'posted'))->orderBy('e.id')->limit(100)->pluck('e.id')->each(fn ($id) => PostFinancialEvent::dispatch($id));
        app(BalanceService::class)->releaseEligible();
        $month = today()->subMonthNoOverflow();
        $from = $month->copy()->startOfMonth()->toDateString();
        $to = $month->copy()->endOfMonth()->toDateString();
        foreach (DB::table('ledger_accounts')->where('account_key', 'like', 'finance:%')->whereNotNull('seller_id')->select('seller_id', 'currency')->distinct()->cursor() as $account) {
            if (! DB::table('seller_statements')->where('seller_id', $account->seller_id)->where('currency', $account->currency)->where('period_start', $from)->where('period_end', $to)->exists()) {
                app(ReconciliationService::class)->statement($account->seller_id, $account->currency, $from, $to);
            }
        }
        if (! config('finance.kill_switch')) {
            foreach (DB::table('payout_batches')->where('approval_status', 'approved')->where('scheduled_at', '<=', now())->whereExists(fn ($q) => $q->selectRaw('1')->from('payouts')->whereColumn('payouts.batch_id', 'payout_batches.id')->where('status', 'dry_run'))->orderBy('id')->limit(20)->get() as $batch) {
                try {
                    app(PayoutService::class)->executeBatch($batch->id);
                } catch (\Throwable) {
                    app(FinancePolicyService::class)->exception('batch:'.$batch->id, $batch->currency, 'batch_execution_blocked', 'Scheduled batch requires approval, eligibility or policy review.');
                }
            }DB::table('payouts')->where('provider', 'mock_payout')->whereIn('status', ['transferring', 'requested'])->where('updated_at', '<', now()->subMinute())->orderBy('id')->limit(50)->pluck('id')->each(fn ($id) => ExecutePayout::dispatch($id));
        }
    }
}
