<?php

namespace App\Modules\Pricing\Models;

use Illuminate\Database\Eloquent\Model;

class PriceHistory extends Model
{
    protected $table = 'price_history';

    protected $guarded = ['id'];

    public $timestamps = false;

    protected function casts(): array
    {
        return ['previous_price' => 'decimal:2', 'current_price' => 'decimal:2'];
    }
}
