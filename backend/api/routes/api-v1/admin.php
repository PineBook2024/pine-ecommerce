<?php

use App\Http\Controllers\AdminController as Admin;
use App\Http\Controllers\CatalogWorkflowController as Workflow;
use App\Http\Controllers\CategoryController;
use App\Http\Controllers\IdentityAccessController;
use App\Http\Controllers\OperationsController;
use App\Modules\Content\Controllers\ContentController;
use App\Modules\Finance\Controllers\FinanceController;
use App\Modules\Orders\Controllers\OrderController;
use App\Modules\Pricing\Controllers\AdminPriceReviewController;
use App\Modules\Pricing\Controllers\PromotionController;
use App\Modules\PrintOnDemand\Controllers\FulfillmentController;
use App\Modules\Refunds\Controllers\RefundController;
use App\Modules\Reporting\Controllers\ReportingController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

Route::prefix('admin')->middleware(['auth:sanctum', 'throttle:90,1', 'privileged:operations.read'])->group(function () {
    Route::middleware('privileged:cms.manage')->group(function () {
        Route::get('categories', [CategoryController::class, 'index']);
        Route::post('categories', [CategoryController::class, 'save']);
        Route::patch('categories/{id}', [CategoryController::class, 'save'])->whereNumber('id');
        Route::delete('categories/{id}', [CategoryController::class, 'remove'])->whereNumber('id');
        Route::get('categories/{id}/image', [CategoryController::class, 'adminImage'])->whereNumber('id');
        Route::post('categories/{id}/image', [CategoryController::class, 'uploadImage'])->whereNumber('id');
        $c = ContentController::class;
        Route::get('content/pages', [$c, 'index']);
        Route::get('content/pages/{id}', [$c, 'show'])->whereNumber('id');
        Route::post('content/pages', [$c, 'draft']);
        Route::post('content/pages/{id}/drafts', [$c, 'draft'])->whereNumber('id');
        Route::post('content/revisions/{id}/publish', [$c, 'publish'])->whereNumber('id')->middleware('privileged:cms.publish');
        Route::post('content/pages/{id}/archive', [$c, 'archive'])->whereNumber('id')->middleware('privileged:cms.publish');
        Route::get('content/{kind}', [$c, 'assets'])->whereIn('kind', ['banners', 'collections']);
        Route::post('content/{kind}', [$c, 'asset'])->whereIn('kind', ['banners', 'collections']);
        Route::patch('content/{kind}/{id}', [$c, 'asset'])->whereIn('kind', ['banners', 'collections'])->whereNumber('id');
    });
    Route::middleware('privileged:marketing.manage')->group(function () {
        $c = ContentController::class;
        Route::get('marketing/campaigns', [$c, 'campaigns']);
        Route::post('marketing/campaigns', [$c, 'campaign']);
        Route::patch('marketing/campaigns/{id}', [$c, 'campaign'])->whereNumber('id');
        Route::post('marketing/campaigns/{id}/{action}', [$c, 'transition'])->whereNumber('id')->whereIn('action', ['publish', 'pause'])->middleware('privileged:marketing.publish');
    });
    Route::middleware('privileged:reports.read')->group(function () {
        Route::get('reporting/sales', [ReportingController::class, 'show']);
        Route::get('reporting/sales/export', [ReportingController::class, 'export']);
    });
    Route::middleware('privileged:security.read')->group(function () {
        $c = App\Modules\Operations\Controllers\OperationsController::class;
        Route::get('operations/overview', [$c, 'overview']);
        Route::get('operations/metrics', [$c, 'metrics']);
        Route::get('operations/events', [$c, 'events']);
        Route::get('operations/audit', [$c, 'audit']);
    });
    Route::middleware('privileged:finance.manage')->group(function () {
        $c = FinanceController::class;
        Route::get('finance/export', [$c, 'export']);
        Route::get('finance/overview', [$c, 'overview']);
        Route::get('finance/policies', [$c, 'policies']);
        Route::post('finance/policies', [$c, 'createPolicy']);
        Route::get('commissions', [$c, 'commissions']);
        Route::get('ledger/transactions', [$c, 'ledger']);
        Route::get('payouts', [$c, 'payouts']);
        Route::get('payout-batches', [$c, 'batches']);
        Route::post('payout-batches', [$c, 'createBatch']);
        Route::get('balance-holds', [$c, 'holds']);
        Route::post('balance-holds', [$c, 'createHold']);
        Route::get('adjustments', [$c, 'adjustments']);
        Route::post('adjustments', [$c, 'createAdjustment']);
        Route::get('disputes', [$c, 'disputes']);
        Route::post('disputes/{id}/evidence', [$c, 'evidence'])->whereNumber('id');
        Route::get('reconciliations', [$c, 'reconciliations']);
        Route::get('reconciliations/{id}', [$c, 'reconciliation'])->whereNumber('id');
        Route::get('finance/exceptions', [$c, 'exceptions']);
        Route::middleware('privileged:finance.approve')->group(function () use ($c) {
            Route::post('finance/exceptions/{id}/resolve', [$c, 'resolveException'])->whereNumber('id');
            Route::post('finance/policies/{id}/approve', [$c, 'approvePolicy'])->whereNumber('id');
            Route::post('commissions/{id}/approve', [$c, 'approveCommission'])->whereNumber('id');
            Route::post('payout-batches/{id}/approve', [$c, 'approveBatch'])->whereNumber('id');
            Route::post('adjustments/{id}/approve', [$c, 'approveAdjustment'])->whereNumber('id');
            Route::post('balance-holds/{id}/release', [$c, 'releaseHold'])->whereNumber('id');
            Route::post('reconciliation-items/{id}/resolve', [$c, 'resolveReconciliation'])->whereNumber('id');
            Route::post('reconciliations/{id}/review', [$c, 'reviewReconciliation'])->whereNumber('id');
        });
        Route::middleware('privileged:payouts.execute')->group(function () use ($c) {
            Route::post('payout-batches/{id}/execute', [$c, 'executeBatch'])->whereNumber('id');
            Route::post('payouts/{id}/retry', [$c, 'retryPayout'])->whereNumber('id');
        });
    });
    Route::middleware('privileged:fulfillment.manage')->group(function () {
        $controller = FulfillmentController::class;
        Route::get('fulfillment/exceptions', [$controller, 'exceptions']);
        Route::post('fulfillment/exceptions/{id}/retry', [$controller, 'retry'])->whereNumber('id');
        Route::post('fulfillment/exceptions/{id}/resolve', [$controller, 'resolve'])->whereNumber('id');
        Route::get('pod-orders', [$controller, 'podOrders']);
        Route::get('pod-orders/{id}', [$controller, 'podOrder'])->whereNumber('id');
        Route::post('pod-orders/{id}/cancel', [$controller, 'cancel'])->whereNumber('id');
        Route::get('shipments', [$controller, 'shipments']);
    });
    Route::get('seller-applications', [IdentityAccessController::class, 'queue'])->middleware('privileged:sellers.review');
    Route::post('seller-applications/{id}/approve', [IdentityAccessController::class, 'approve'])->middleware('privileged:sellers.review')->whereNumber('id');
    Route::post('seller-applications/{id}/reject', [IdentityAccessController::class, 'reject'])->middleware('privileged:sellers.review')->whereNumber('id');
    Route::post('sellers/{id}/suspend', [IdentityAccessController::class, 'suspend'])->middleware('privileged:access.manage')->whereNumber('id');
    Route::get('book-submissions', [Workflow::class, 'queue'])->middleware('privileged:catalog.review');
    Route::get('book-submissions/{id}', [Workflow::class, 'review'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::post('book-submissions/{id}/start-review', [Workflow::class, 'startReview'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::post('book-submissions/{id}/approve', [Workflow::class, 'approve'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::post('book-submissions/{id}/request-changes', [Workflow::class, 'changes'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::post('book-submissions/{id}/reject', [Workflow::class, 'reject'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::post('listings/{id}/suspend', [Workflow::class, 'suspend'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::get('listings/{id}', [OperationsController::class, 'listing'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::get('files/{id}/download', [OperationsController::class, 'file'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::get('reports', [OperationsController::class, 'analytics']);
    Route::get('customers/{id}', [OperationsController::class, 'customer'])->middleware('privileged:access.manage')->whereNumber('id');
    Route::post('commissions', [FinanceController::class, 'createCommission'])->middleware('privileged:finance.manage');
    Route::post('reconciliations', function (Request $r) {
        return $r->has('period') && ! $r->has('period_start')
            ? app(OperationsController::class)->reconcile($r)
            : app(FinanceController::class)->createReconciliation($r);
    })->middleware('privileged:finance.manage');
    Route::post('collections', [OperationsController::class, 'collection'])->middleware('privileged:cms.manage');
    Route::post('banners', [OperationsController::class, 'banner'])->middleware('privileged:cms.manage');
    Route::post('reviews/{id}/moderate', [OperationsController::class, 'moderateReview'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::get('reviews', fn () => ['data' => DB::table('reviews')->orderByDesc('id')->paginate(30)])->middleware('privileged:catalog.review');
    Route::get('dashboard', [Admin::class, 'dashboard']);
    Route::get('sellers', [Admin::class, 'sellers'])->middleware('privileged:sellers.review');
    Route::post('sellers/{id}/approve', [Admin::class, 'sellerDecision'])->middleware('privileged:sellers.review')->whereNumber('id');
    Route::get('listings/pending', [Admin::class, 'pending'])->middleware('privileged:catalog.review');
    Route::post('listings/{id}/approve', [Admin::class, 'listingDecision'])->middleware('privileged:catalog.review')->whereNumber('id');
    Route::post('refunds/{id}/approve', [RefundController::class, 'approve'])->middleware('privileged:refunds.manage')->whereNumber('id');
    Route::post('payouts', [Admin::class, 'payout'])->middleware('privileged:finance.manage');
    Route::post('cms', [ContentController::class, 'legacy'])->middleware('privileged:cms.manage');
    Route::post('promotions', [Admin::class, 'coupon'])->middleware('privileged:cms.manage');
    Route::post('users/{id}/role', [Admin::class, 'access'])->middleware('privileged:access.manage')->whereNumber('id');
    Route::post('support/{id}/reply', [Admin::class, 'supportReply'])->middleware('privileged:support.manage')->whereNumber('id');
    Route::get('orders', [OrderController::class, 'index'])->middleware('privileged:orders.read');
    Route::get('orders/{id}', [OrderController::class, 'show'])->middleware('privileged:orders.read')->whereNumber('id');
    Route::post('orders/{id}/cancel', [OrderController::class, 'cancel'])->middleware('privileged:payments.manage')->whereNumber('id');
    Route::get('payments', [OrderController::class, 'payments'])->middleware('privileged:payments.read');
    Route::post('payments/{id}/reconcile', [OrderController::class, 'reconcile'])->middleware('privileged:payments.manage')->whereNumber('id');
    Route::get('checkout-exceptions', [OrderController::class, 'exceptions'])->middleware('privileged:payments.read');
    Route::post('payment-events/{id}/retry', [OrderController::class, 'retryEvent'])->middleware('privileged:payments.manage')->whereNumber('id');
    Route::get('refunds', [RefundController::class, 'index'])->middleware('privileged:refunds.manage');
    Route::post('refunds', [RefundController::class, 'create'])->middleware('privileged:refunds.manage');
    Route::post('refunds/{id}/retry', [RefundController::class, 'retry'])->middleware('privileged:refunds.manage')->whereNumber('id');
    Route::match(['GET', 'PUT'], 'commerce/settings', [OrderController::class, 'settings'])->middleware('privileged:access.manage');
    Route::get('{resource}', [Admin::class, 'records'])->whereIn('resource', ['orders', 'payments', 'payouts', 'refunds', 'reconciliations', 'audit-events', 'pod-fulfillment', 'catalog', 'customers', 'cms', 'promotions', 'commissions', 'support', 'ledger']);
});

Route::prefix('admin')->middleware(['auth:sanctum', 'privileged:operations.read', 'throttle:pricing-write'])->group(function () {
    Route::middleware('privileged:pricing.review')->group(function () {
        Route::get('pricing/revisions', [AdminPriceReviewController::class, 'index']);
        Route::post('pricing/revisions/{id}/approve', [AdminPriceReviewController::class, 'approve'])->whereNumber('id');
        Route::post('pricing/revisions/{id}/reject', [AdminPriceReviewController::class, 'reject'])->whereNumber('id');
        Route::get('pricing/audit', [AdminPriceReviewController::class, 'audit']);
        Route::get('pricing/policies', [AdminPriceReviewController::class, 'policies']);
        Route::get('pricing/promotions', [PromotionController::class, 'index']);
        Route::post('promotions/{id}/approve', [PromotionController::class, 'approve'])->whereNumber('id');
    });
    Route::middleware('privileged:pricing.manage')->group(function () {
        Route::put('pricing/policies/{id}', [AdminPriceReviewController::class, 'policy'])->whereNumber('id');
        Route::post('pricing/promotions', [PromotionController::class, 'create']);
        Route::patch('pricing/promotions/{id}', [PromotionController::class, 'update'])->whereNumber('id');
        Route::post('pricing/promotions/{id}/pause', [PromotionController::class, 'pause'])->whereNumber('id');
        Route::post('pricing/promotions/{id}/cancel', [PromotionController::class, 'cancel'])->whereNumber('id');
    });
});
