<?php

namespace App\Modules\Pricing\Policies;

use App\Models\User;
use App\Modules\Pricing\Models\Promotion;
use Illuminate\Support\Facades\DB;

class PromotionPolicy
{
    public function update(User $user, Promotion $promotion): bool
    {
        return $user->status === 'active' && $user->hasVerifiedEmail() && ($user->can('pricing.manage') || ($promotion->owner_type === 'seller' && DB::table('seller_members')->where('user_id', $user->id)->where('seller_id', $promotion->seller_id)->where('membership_status', 'active')->exists()));
    }
}
