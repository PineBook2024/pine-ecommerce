<?php

use App\Http\Controllers\CatalogWorkflowController as Workflow;
use App\Http\Controllers\IdentityAccessController;
use App\Http\Controllers\OperationsController;
use App\Http\Controllers\SellerController as Seller;
use App\Modules\DigitalDelivery\Services\CatalogUploads;
use App\Modules\DigitalDelivery\Services\DeliveryService;
use App\Modules\Finance\Controllers\FinanceController;
use App\Modules\Orders\Controllers\OrderController;
use App\Modules\Pricing\Controllers\PromotionController;
use App\Modules\Pricing\Controllers\SellerPriceController;
use App\Modules\PrintOnDemand\Controllers\FulfillmentController;
use App\Modules\Reporting\Controllers\ReportingController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::prefix('seller')->middleware(['auth:sanctum', 'throttle:90,1'])->group(function () {
    Route::get('applications/me', [IdentityAccessController::class, 'applications']);
    Route::get('context', [IdentityAccessController::class, 'context']);
    Route::post('context/select', [IdentityAccessController::class, 'select']);
    Route::get('applications', [Seller::class, 'applications']);
    Route::post('applications', function (Request $request) {
        return $request->has('proposed_name') ? app(IdentityAccessController::class)->apply($request) : app(Seller::class)->apply($request);
    })->middleware('throttle:6,1');
    Route::middleware('seller')->group(function () {
        Route::get('catalog-options', [Workflow::class, 'options']);
        Route::get('dashboard', [Seller::class, 'dashboard']);
        Route::get('books', [Workflow::class, 'index']);
        Route::post('books', [Workflow::class, 'create']);
        Route::get('books/{id}', [Workflow::class, 'show'])->whereNumber('id');
        Route::patch('books/{id}', [Workflow::class, 'update'])->whereNumber('id');
        Route::post('books/{id}/submit', [Workflow::class, 'submit'])->middleware('throttle:catalog-submit')->whereNumber('id');
        Route::post('books/{id}/rights', [Workflow::class, 'rights'])->whereNumber('id');
        Route::post('books/{id}/editions', [Workflow::class, 'addEdition'])->whereNumber('id');
        Route::patch('editions/{id}', [Workflow::class, 'updateEdition'])->whereNumber('id');
        Route::post('editions', fn (Request $r) => app(Workflow::class)->addEdition($r, (int) $r->input('listing_id')));
        Route::get('books/{id}/validation', [Workflow::class, 'validation'])->whereNumber('id');
        Route::get('books/{id}/reviews', [Workflow::class, 'reviews'])->whereNumber('id');
        Route::delete('books/{id}', [Workflow::class, 'archive'])->whereNumber('id');
        Route::get('files/{id}/preview', fn (Request $r, int $id) => app(CatalogUploads::class)->preview($r, $id))->whereNumber('id');
        Route::delete('files/{id}', fn (Request $r, int $id) => app(CatalogUploads::class)->remove($r, $id))->whereNumber('id');
        Route::post('files/upload-intents', fn (Request $r) => app(CatalogUploads::class)->intent($r))->middleware('throttle:catalog-upload');
        Route::post('files/{id}/upload', fn (Request $r, string $id) => app(CatalogUploads::class)->upload($r, $id))->name('catalog.upload');
        Route::post('files/{id}/complete', fn (Request $r, int $id) => app(CatalogUploads::class)->complete($r, $id))->whereNumber('id');
        Route::patch('skus/{id}/prices', [Seller::class, 'price'])->whereNumber('id');
        Route::get('orders', [OrderController::class, 'index']);
        Route::get('orders/{id}', [OrderController::class, 'show'])->whereNumber('id');
        Route::get('orders/{id}/fulfillment', [FulfillmentController::class, 'seller'])->whereNumber('id');
        Route::get('pod-products', [FulfillmentController::class, 'products']);
        Route::post('editions/{id}/pod-validation', [FulfillmentController::class, 'validateProduct'])->whereNumber('id');
        Route::get('earnings', [FinanceController::class, 'summary']);
        Route::get('payouts', [FinanceController::class, 'payouts']);
        Route::get('analytics', [OperationsController::class, 'analytics']);
        Route::post('uploads/intents', fn (Request $r) => app(DeliveryService::class)->intent($r))->middleware('throttle:catalog-upload');
        Route::post('uploads/{id}', fn (Request $r, string $id) => app(DeliveryService::class)->upload($r, $id));
    });
});

Route::prefix('seller')->middleware(['auth:sanctum', 'seller', 'throttle:pricing-write'])->group(function () {
    Route::get('pricing/skus', [SellerPriceController::class, 'skus']);
    Route::get('skus/{sku}/prices', [SellerPriceController::class, 'prices'])->whereNumber('sku');
    Route::post('skus/{sku}/price-revisions', [SellerPriceController::class, 'create'])->whereNumber('sku');
    Route::get('price-revisions', [SellerPriceController::class, 'history']);
    Route::patch('price-revisions/{id}', [SellerPriceController::class, 'update'])->whereNumber('id');
    Route::post('price-revisions/{id}/submit', [SellerPriceController::class, 'submit'])->whereNumber('id');
    Route::get('promotions', [PromotionController::class, 'index']);
    Route::post('promotions', [PromotionController::class, 'create']);
    Route::patch('promotions/{id}', [PromotionController::class, 'update'])->whereNumber('id');
    Route::post('promotions/{id}/pause', [PromotionController::class, 'pause'])->whereNumber('id');
    Route::post('promotions/{id}/cancel', [PromotionController::class, 'cancel'])->whereNumber('id');
});

Route::prefix('seller')->middleware(['auth:sanctum', 'seller', 'throttle:commerce'])->group(function () {
    Route::get('sales/summary', [OrderController::class, 'summary']);
    Route::get('order-lines/export', [OrderController::class, 'export']);
});

Route::prefix('seller')->middleware(['auth:sanctum', 'seller', 'throttle:commerce'])->group(function () {
    $c = FinanceController::class;
    Route::get('earnings/summary', [$c, 'summary']);
    Route::get('earnings/transactions', [$c, 'transactions']);
    Route::get('balances', [$c, 'balances']);
    Route::get('payouts/{id}', [$c, 'payout'])->whereNumber('id');
    Route::get('payout-eligibility', [$c, 'eligibility']);
    Route::post('payout-account/onboarding', [$c, 'onboarding']);
    Route::get('payout-account/status', [$c, 'account']);
    Route::get('statements', [$c, 'statements']);
    Route::post('statements/generate', [$c, 'generateStatement']);
    Route::get('statements/{id}/download', [$c, 'downloadStatement'])->whereNumber('id');
    Route::get('disputes', [$c, 'disputes']);
});

Route::prefix('seller')->middleware(['auth:sanctum', 'seller', 'throttle:30,1'])->group(function () {
    Route::get('reporting/sales', [ReportingController::class, 'show']);
    Route::get('reporting/sales/export', [ReportingController::class, 'export']);
});
