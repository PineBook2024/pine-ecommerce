<?php

namespace App\Modules\Payments\Jobs;

use App\Modules\Checkout\Services\CommerceService;
use App\Modules\Payments\Services\PaymentService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ExpireCheckouts implements ShouldQueue
{
    use Queueable;

    public function handle(): void
    {
        DB::table('checkout_sessions')->whereNotNull('quote_id')->whereIn('status', ['quoted', 'payment_pending'])->where('expires_at', '<=', now())->orderBy('id')->chunkById(50, function ($rows) {
            foreach ($rows as $s) {
                try {
                    if ($s->status === 'payment_pending') {
                        $p = DB::table('payments')->where('checkout_session_id', $s->id)->first();
                        app(PaymentService::class)->reconcile($p->id);
                        $current = DB::table('checkout_sessions')->find($s->id);
                        if ($current->status === 'payment_pending') {
                            app(PaymentService::class)->cancel($s->id);
                        }
                    } else {
                        app(CommerceService::class)->cancel($s->id, 'expired');
                    }
                } catch (\Throwable) {
                    DB::table('checkout_sessions')->where('id', $s->id)->update(['failure_code' => 'expiry_reconciliation_required', 'updated_at' => now()]);
                }
            }
        });
    }
}
