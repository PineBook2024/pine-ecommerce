<?php

use App\Modules\Payments\Controllers\PaymentWebhookController;
use App\Modules\PrintOnDemand\Controllers\PodWebhookController;
use Illuminate\Support\Facades\Route;

Route::post('webhooks/payments/{provider}', [PaymentWebhookController::class, 'receive'])->middleware('throttle:180,1');
Route::post('webhooks/pod/{provider}', [PodWebhookController::class, 'receive'])->middleware('throttle:180,1');
