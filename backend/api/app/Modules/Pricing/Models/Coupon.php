<?php

namespace App\Modules\Pricing\Models;

use Illuminate\Database\Eloquent\Model;

class Coupon extends Model
{
    protected $table = 'coupons';

    protected $guarded = ['id'];

    public $timestamps = true;

    protected function casts(): array
    {
        return ['active' => 'boolean', 'amount' => 'decimal:2'];
    }
}
