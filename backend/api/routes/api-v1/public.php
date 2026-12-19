<?php

use App\Http\Controllers\CatalogController as Catalog;
use App\Http\Controllers\CategoryController;
use App\Modules\Content\Controllers\ContentController;
use App\Modules\Pricing\Controllers\PublicPriceController;
use Illuminate\Support\Facades\Route;

Route::middleware('throttle:120,1')->group(function () {
    Route::get('home', [ContentController::class, 'home']);
    Route::get('books', [Catalog::class, 'index']);
    Route::get('search', [Catalog::class, 'index']);
    Route::get('books/{slug}/editions', [Catalog::class, 'editions']);
    Route::get('books/{id}/images/{fileId}', [Catalog::class, 'image'])->whereNumber(['id', 'fileId']);
    Route::get('books/{id}/cover', [Catalog::class, 'cover'])->whereNumber('id');
    Route::get('books/{slug}', [Catalog::class, 'show']);
    Route::get('categories/{id}/image', [CategoryController::class, 'image'])->whereNumber('id');
    Route::get('categories', [Catalog::class, 'categories']);
    Route::get('{type}/{slug}', [Catalog::class, 'person'])->whereIn('type', ['authors', 'publishers']);
    Route::get('collections/{slug}', [Catalog::class, 'collection']);
    Route::get('pages/{slug}', [ContentController::class, 'publicPage']);
});

Route::get('public/skus/{sku}/price', [PublicPriceController::class, 'show'])->whereNumber('sku');
Route::get('public/books/{slug}/prices', [PublicPriceController::class, 'book']);
Route::post('pricing/preview', [PublicPriceController::class, 'preview'])->middleware('throttle:pricing-preview');
