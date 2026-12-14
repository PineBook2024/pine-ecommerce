<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\TransientToken;
use Symfony\Component\HttpFoundation\Response;

class PrivilegedAccess
{
    public function handle(Request $request, Closure $next, string $permission = 'operations.read'): Response
    {
        $user = $request->user();
        abort_unless($user->status === 'active' && $user->hasVerifiedEmail(), 403);
        abort_unless($user->can($permission), 403);
        abort_unless($user->two_factor_confirmed_at && ($user->currentAccessToken() instanceof TransientToken ? ($request->hasSession() && $request->session()->get('mfa_user_id') === $user->id) : $user->tokenCan('mfa')), 403, 'Two-factor authentication required.');

        return $next($request);
    }
}
