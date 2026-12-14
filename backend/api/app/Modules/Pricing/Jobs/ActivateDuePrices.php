<?php

namespace App\Modules\Pricing\Jobs;

use App\Modules\Pricing\Services\PricingService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ActivateDuePrices implements ShouldQueue
{
    use Queueable;

    public function handle(PricingService $pricing): void
    {
        DB::table('price_revisions')->whereIn('status', ['scheduled', 'approved'])->where('effective_at', '<=', now())->orderBy('id')->chunkById(100, function ($rows) use ($pricing) {
            foreach ($rows as $row) {
                $pricing->activate($row->id);
            }
        });
    }
}
