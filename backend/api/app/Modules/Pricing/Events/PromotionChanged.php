<?php

namespace App\Modules\Pricing\Events;

class PromotionChanged
{
    public function __construct(public int $promotionId, public int $version) {}
}
