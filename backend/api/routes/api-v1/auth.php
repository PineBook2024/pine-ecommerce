<?php

use App\Modules\Identity\Controllers\AuthController as Auth;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->group(function () {
    Route::get('email/verify/{id}/{hash}', [Auth::class, 'verifyCallback'])->middleware('throttle:6,1')->name('verification.callback');
    Route::post('register', [Auth::class, 'register'])->middleware('throttle:auth-write');
    Route::post('login', [Auth::class, 'login'])->middleware('throttle:auth-write');
    Route::post('forgot-password', [Auth::class, 'forgot'])->middleware('throttle:auth-write');
    Route::post('reset-password', [Auth::class, 'reset'])->middleware('throttle:auth-write');
    Route::middleware(['auth:sanctum', 'throttle:120,1'])->group(function () {
        Route::get('me', [Auth::class, 'me']);
        Route::post('logout', [Auth::class, 'logout']);
        Route::post('verify-email', [Auth::class, 'verify'])->name('verification.verify');
        Route::post('resend-verification', [Auth::class, 'resend'])->middleware('throttle:6,1,verification-resend:');
        Route::post('email/verification-notification', [Auth::class, 'resend'])->middleware('throttle:6,1,verification-resend:');
        Route::post('two-factor', [Auth::class, 'twoFactor']);
    });
});
