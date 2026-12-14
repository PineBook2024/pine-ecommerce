<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ActiveAccount
{
    public function handle(Request $r, Closure $next): Response
    {
        abort_unless($r->user()->status === 'active', 403, 'Account is inactive.');

        return $next($r);
    }
}
