<?php

namespace App\Modules\FinancialLedger\Jobs;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Ledger\Services\FinancePostingService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class PostFinancialEvent implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $eventId) {}

    public function backoff(): array
    {
        return [30, 120, 600];
    }

    public function handle(FinancePostingService $s): void
    {
        $s->process($this->eventId);
    }

    public function failed(?\Throwable $e): void
    {
        $event = DB::table('financial_events')->find($this->eventId);
        if ($event) {
            app(FinancePolicyService::class)->exception('posting:'.$event->id, $event->currency, 'financial_posting_failed', 'Review immutable source facts and retry the same financial event.');
        }
        DB::table('finance_event_postings')->updateOrInsert(['financial_event_id' => $this->eventId], ['status' => 'failed', 'error_code' => 'financial_posting_review_required', 'created_at' => now(), 'updated_at' => now()]);
    }
}
