<?php

use App\Http\Controllers\CustomerController as Customer;
use App\Http\Controllers\OperationsController;
use App\Http\Middleware\ActiveAccount;
use App\Modules\Cart\Controllers\CartController;
use App\Modules\Checkout\Controllers\CheckoutController;
use App\Modules\Content\Controllers\ContentController;
use App\Modules\DigitalDelivery\Controllers\LibraryController;
use App\Modules\DigitalDelivery\Services\DeliveryService;
use App\Modules\Orders\Controllers\OrderController;
use App\Modules\PrintOnDemand\Controllers\FulfillmentController;
use App\Modules\Refunds\Controllers\RefundController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'throttle:120,1', ActiveAccount::class])->group(function () {
    Route::post('books/{id}/reviews', [OperationsController::class, 'review'])->whereNumber('id');
    Route::match(['GET', 'POST'], 'support/{id}', [OperationsController::class, 'ticket'])->whereNumber('id');
    Route::post('notifications/{id}/read', [OperationsController::class, 'readNotification']);

    Route::get('library', [LibraryController::class, 'index']);
    Route::get('library/{id}', [LibraryController::class, 'show'])->whereNumber('id');
    Route::post('library/{id}/download', [LibraryController::class, 'download'])->middleware('throttle:download')->whereNumber('id');
    Route::get('orders/{id}/fulfillment', [FulfillmentController::class, 'customer'])->whereNumber('id');
    Route::get('orders/{id}/shipments', [FulfillmentController::class, 'customerShipments'])->whereNumber('id');
    Route::get('downloads/{event}', fn (Request $r, string $event) => app(DeliveryService::class)->redeem($r, $event))->name('download.redeem');
    Route::get('wishlist', [Customer::class, 'wishlist']);
    Route::post('wishlist/items', [Customer::class, 'wishlist']);
    Route::delete('wishlist/items/{id}', [Customer::class, 'removeWishlist'])->whereNumber('id');
    Route::match(['GET', 'PATCH'], 'account/profile', [Customer::class, 'profile']);
    Route::match(['GET', 'POST'], 'account/addresses', [Customer::class, 'addresses']);
    Route::match(['GET', 'POST'], 'support', [Customer::class, 'support']);
    Route::get('notifications', [Customer::class, 'notifications']);
});

Route::middleware('throttle:commerce')->group(function () {
    Route::get('cart', [CartController::class, 'show']);
    Route::post('cart/items', [CartController::class, 'save']);
    Route::match(['PATCH', 'DELETE'], 'cart/items/{id}', [CartController::class, 'save'])->whereNumber('id');
    Route::post('checkout/quotes', [CheckoutController::class, 'quote']);
    Route::post('checkout/quote', [CheckoutController::class, 'quote']);
    Route::get('checkout/quotes/{id}', [CheckoutController::class, 'showQuote'])->whereUuid('id');
    Route::middleware(['auth:sanctum', ActiveAccount::class])->group(function () {
        Route::post('cart/merge', [CartController::class, 'merge']);
        Route::post('checkout/sessions', [CheckoutController::class, 'start']);
        Route::post('checkout/sessions/{id}/payment', [CheckoutController::class, 'payment'])->whereUuid('id');
        Route::get('checkout/sessions/{id}/status', [CheckoutController::class, 'status'])->whereUuid('id');
        Route::post('checkout/sessions/{id}/cancel', [CheckoutController::class, 'cancel'])->whereUuid('id');
        Route::post('checkout/sessions/{id}/sandbox-confirm', fn () => abort(410, 'Client-side payment confirmation is retired. Await verified provider state.'));
        Route::get('orders', [OrderController::class, 'index']);
        Route::get('orders/{id}', [OrderController::class, 'show'])->whereNumber('id');
        Route::post('orders/{id}/refund-requests', [RefundController::class, 'request'])->whereNumber('id');
    });
});

Route::match(['GET', 'PUT'], 'marketing/preferences', [ContentController::class, 'preferences'])->middleware(['auth:sanctum', 'throttle:20,1']);
