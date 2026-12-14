<?php

namespace App\Modules\DigitalDelivery\Models;

use Illuminate\Database\Eloquent\Model;

class Entitlement extends Model
{
    protected $table = 'digital_entitlements';

    protected $guarded = ['id'];

    public $timestamps = false;

    protected function casts(): array
    {
        return ['granted_at' => 'datetime', 'revoked_at' => 'datetime'];
    }
}
