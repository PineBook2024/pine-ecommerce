<?php

use App\Modules\FinancialLedger\Jobs\ReconcileFinance;
use App\Modules\Operations\Services\ReadinessService;
use App\Modules\Payments\Jobs\ExpireCheckouts;
use App\Modules\Payments\Jobs\ProcessPaymentEvent;
use App\Modules\Payments\Jobs\ReconcilePayment;
use App\Modules\Pricing\Jobs\ActivateDuePrices;
use App\Modules\Pricing\Jobs\ExpirePromotions;
use App\Modules\Pricing\Jobs\SyncPricingSurfaces;
use App\Modules\PrintOnDemand\Jobs\ReconcileFulfillment;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::job(new ActivateDuePrices)->everyMinute()->withoutOverlapping();
Schedule::job(new ExpirePromotions)->everyMinute()->withoutOverlapping();
Schedule::call(function () {
    DB::table('pricing_sync_events')->whereNull('delivered_at')->orderBy('id')->limit(100)->get()->each(fn ($event) => SyncPricingSurfaces::dispatch($event->id));
})->name('pricing-sync-reconcile')->everyMinute()->withoutOverlapping();

Schedule::job(new ExpireCheckouts)->everyMinute()->withoutOverlapping();
Schedule::job(new ReconcileFinance)->everyFiveMinutes()->withoutOverlapping();
Schedule::job(new ReconcileFulfillment)->everyFiveMinutes()->withoutOverlapping();
Schedule::call(function () {
    DB::table('payment_events')->where('processing_status', 'received')->where('received_at', '<', now()->subMinute())->orderBy('id')->limit(100)->get()->each(fn ($e) => ProcessPaymentEvent::dispatch($e->id));
    DB::table('payments')->where('provider', 'stripe')->whereIn('status', ['requires_payment_method', 'pending'])->where('updated_at', '<', now()->subMinutes(2))->whereNotNull('checkout_session_id')->orderBy('id')->limit(50)->get()->each(fn ($p) => ReconcilePayment::dispatch($p->id));
})->name('commerce-reconciliation')->everyFiveMinutes()->withoutOverlapping();

Schedule::call(fn () => Cache::put('operations:scheduler_at', time(), 300))->name('operations-heartbeat')->everyMinute()->withoutOverlapping();
Schedule::call(fn () => DB::table('operational_events')->where('created_at', '<', now()->subDays(7))->delete())->name('operations-event-retention')->daily()->withoutOverlapping();
Artisan::command('marketplace:readiness', function () {
    $report = app(ReadinessService::class)->assessment();
    $this->line(json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

    return $report['ready'] ? 0 : 1;
})->purpose('Read-only staging configuration and dependency assessment; never enables live integrations');
