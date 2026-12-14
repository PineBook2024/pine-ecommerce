<?php

namespace App\Modules\Pricing\Policies;

use App\Models\User;
use App\Modules\Pricing\Models\PriceRevision;
use Illuminate\Support\Facades\DB;

class PriceRevisionPolicy
{
    public function update(User $user, PriceRevision $revision): bool
    {
        return $user->status === 'active' && $user->hasVerifiedEmail() && DB::table('seller_members')->where('user_id', $user->id)->where('seller_id', $revision->seller_id)->where('membership_status', 'active')->exists();
    }

    public function review(User $user, PriceRevision $revision): bool
    {
        return $user->can('pricing.review') && $user->id !== $revision->submitted_by && ! DB::table('seller_members')->where('seller_id', $revision->seller_id)->where('user_id', $user->id)->exists();
    }
}
