<?php

namespace App\Modules\Payments\Jobs;

use App\Modules\Disputes\Services\DisputeService;
use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Payments\Services\PaymentService;
use App\Modules\Payouts\Services\PayoutService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ProcessPaymentEvent implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function __construct(public int $eventId) {}

    public function backoff(): array
    {
        return [10, 30, 120, 300];
    }

    public function handle(PaymentService $payments): void
    {
        $existing = DB::table('payment_events')->find($this->eventId);
        if (! $existing || in_array($existing->processing_status, ['processed', 'ignored'], true)) {
            return;
        }
        DB::table('payment_events')->where('id', $this->eventId)->increment('attempts');
        DB::transaction(function () use ($payments) {
            $event = DB::table('payment_events')->where('id', $this->eventId)->lockForUpdate()->first();
            if (! $event || in_array($event->processing_status, ['processed', 'ignored'], true)) {
                return;
            }
            $data = json_decode($event->normalized_payload, true);
            $payments->apply($data);
            if (app(FinancePolicyService::class)->enabled()) {
                if ($event->provider === 'mock_payout' && $data['status'] === 'finance') {
                    app(PayoutService::class)->event($data);
                } elseif ($event->provider === 'stripe' && isset($data['finance_dispute'])) {
                    app(DisputeService::class)->receive($data['finance_dispute']);
                }
            }
            DB::table('payment_events')->where('id', $event->id)->update(['processing_status' => $data['status'] === 'unknown' ? 'ignored' : 'processed', 'processed_at' => now(), 'last_error' => null]);
        });
    }

    public function failed(?\Throwable $error): void
    {
        DB::table('payment_events')->where('id', $this->eventId)->update(['processing_status' => 'failed', 'last_error' => 'Payment event requires manual review']);
    }
}
