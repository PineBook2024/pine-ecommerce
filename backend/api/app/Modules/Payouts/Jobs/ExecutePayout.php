<?php

namespace App\Modules\Payouts\Jobs;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Payouts\Services\PayoutService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ExecutePayout implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $payoutId) {}

    public function backoff(): array
    {
        return [30, 120, 600];
    }

    public function failed(?\Throwable $e): void
    {
        $p = DB::table('payouts')->find($this->payoutId);
        if ($p) {
            app(FinancePolicyService::class)->exception('payout-job:'.$p->id, $p->currency, 'payout_job_failed', 'Look up existing provider requests and review eligibility before retry.', $p->seller_id);
        }
    }

    public function handle(PayoutService $s): void
    {
        $s->execute($this->payoutId);
    }
}
