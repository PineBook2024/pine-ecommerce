<?php

namespace App\Policies;

use App\Models\User;
use App\Modules\Catalog\Models\Listing;
use Illuminate\Support\Facades\DB;

class ListingPolicy
{
    public function view(User $user, Listing $listing): bool
    {
        return $user->status === 'active' && $user->hasVerifiedEmail()
            && DB::table('seller_members')->join('sellers', 'sellers.id', '=', 'seller_members.seller_id')
                ->where('seller_members.user_id', $user->id)->where('seller_members.seller_id', $listing->seller_id)
                ->where('sellers.status', 'approved')->where('seller_members.membership_status', 'active')->exists();
    }

    public function update(User $user, Listing $listing): bool
    {
        return $this->view($user, $listing)
            && DB::table('seller_members')->where('seller_id', $listing->seller_id)->where('user_id', $user->id)->whereRaw("COALESCE(member_role, role) IN ('owner', 'editor', 'publisher_manager')")->exists();
    }
}
