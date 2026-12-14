<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class SellerAccess
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless($request->user()->status === 'active' && $request->user()->hasVerifiedEmail(), 403, 'Verify your email first.');
        $query = DB::table('sellers')->join('seller_members', 'sellers.id', '=', 'seller_members.seller_id')
            ->where('seller_members.user_id', $request->user()->id)->where('sellers.status', 'approved')->where('seller_members.membership_status', 'active');
        if ($context = $request->header('X-Seller-ID') ?? ($request->hasSession() ? $request->session()->get('seller_id') : null)) {
            $query->where('sellers.id', $context);
        }
        $seller = $query->select('sellers.*')->selectRaw('COALESCE(seller_members.member_role, seller_members.role) as member_role')->first();
        abort_unless($seller, $context ? 404 : 403, 'An approved seller membership is required.');
        if (! $request->isMethod('GET') && ! $request->is('api/v1/seller/context/select')) {
            abort_unless(in_array($seller->member_role, ['owner', 'editor', 'publisher_manager'], true), 403);
        }
        $request->attributes->set('seller', $seller);

        return $next($request);
    }
}
