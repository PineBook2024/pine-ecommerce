<?php

namespace App\Modules\Pricing\Models;

use Illuminate\Database\Eloquent\Model;

class PricingPolicy extends Model
{
    protected $table = 'pricing_policies';

    protected $guarded = ['id'];

    public $timestamps = true;

    protected function casts(): array
    {
        return ['min_price' => 'decimal:2', 'max_price' => 'decimal:2', 'approval_required' => 'boolean'];
    }
}
