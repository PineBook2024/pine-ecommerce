<?php

namespace App\Modules\Pricing\Models;

use Illuminate\Database\Eloquent\Model;

class SkuPrice extends Model
{
    protected $table = 'edition_prices';

    protected $guarded = ['id'];

    public $timestamps = true;

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'compare_at' => 'decimal:2', 'active' => 'boolean', 'effective_from' => 'immutable_datetime', 'effective_until' => 'immutable_datetime'];
    }
}
