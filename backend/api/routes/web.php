<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json(['service' => 'Book Marketplace API', 'health' => '/api/v1/health']);
});
