<?php

namespace App\Modules\Editions\Models;

use Illuminate\Database\Eloquent\Model;

class Edition extends Model
{
    protected $table = 'editions';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['specifications' => 'array'];
    }
}
