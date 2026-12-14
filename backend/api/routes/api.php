<?php

use App\Modules\Operations\Controllers\OperationsController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('health/ready', [OperationsController::class, 'ready'])->middleware('throttle:30,1');
    Route::get('health', fn () => ['data' => ['status' => 'ok', 'service' => 'book-marketplace-api', 'version' => 'v1']]);
    foreach (['public', 'auth', 'customer', 'seller', 'admin', 'webhooks'] as $file) {
        $path = __DIR__.'/api-v1/'.$file.'.php';
        if (file_exists($path)) {
            require $path;
        }
    }
});
