<?php

namespace App\Modules\Pricing\Models;

use Illuminate\Database\Eloquent\Model;

class PriceRevision extends Model
{
    protected $table = 'price_revisions';

    protected $guarded = ['id'];

    public $timestamps = true;

    protected function casts(): array
    {
        return ['old_amount' => 'decimal:2', 'proposed_amount' => 'decimal:2', 'compare_at_amount' => 'decimal:2', 'effective_at' => 'immutable_datetime'];
    }
}
