<?php

namespace App\Modules\Pricing\Models;

use Illuminate\Database\Eloquent\Model;

class Promotion extends Model
{
    protected $table = 'promotions';

    protected $guarded = ['id'];

    public $timestamps = true;

    protected function casts(): array
    {
        return ['discount_value' => 'decimal:2', 'starts_at' => 'immutable_datetime', 'ends_at' => 'immutable_datetime'];
    }
}
