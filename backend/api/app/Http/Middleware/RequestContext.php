<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class RequestContext
{
    public function handle(Request $request, Closure $next): Response
    {
        $request->attributes->set('request_id', (string) Str::uuid());
        $request->attributes->set('request_started', microtime(true));
        $response = $next($request);
        $response->headers->set('X-Request-ID', $request->attributes->get('request_id'));
        $response->headers->set('X-Content-Type-Options', 'nosniff');

        if ($response instanceof JsonResponse) {
            $payload = $response->getData(true);
            if (is_array($payload) && (array_key_exists('data', $payload) || isset($payload['error']))) {
                $payload += ['data' => null, 'meta' => ['request_id' => $request->attributes->get('request_id')], 'errors' => isset($payload['error']) ? [$payload['error']] : []];
                $response->setData($payload);
            }
            $response->headers->set('Cache-Control', 'private, no-store');
        }

        $response->headers->set('Referrer-Policy', 'no-referrer');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

        return $response;
    }

    public function terminate(Request $request, Response $response): void
    {
        try {
            if (Schema::hasTable('operational_events')) {
                DB::table('operational_events')->insert(['request_id' => $request->attributes->get('request_id', (string) Str::uuid()), 'route' => substr($request->route()?->uri() ?? 'unmatched', 0, 250), 'method' => $request->method(), 'status_code' => $response->getStatusCode(), 'duration_ms' => max(0, (int) ((microtime(true) - $request->attributes->get('request_started', microtime(true))) * 1000)), 'created_at' => now()]);
            }
        } catch (\Throwable) {
            Log::warning('Operational event storage unavailable');
        }
    }
}
