<?php

use App\Http\Middleware\PrivilegedAccess;
use App\Http\Middleware\RequestContext;
use App\Http\Middleware\SellerAccess;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        $middleware->api(prepend: [RequestContext::class]);
        $middleware->alias(['seller' => SellerAccess::class, 'privileged' => PrivilegedAccess::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->report(function (Throwable $e) {
            Log::error('Application exception', ['exception_type' => get_class($e), 'request_id' => request()->attributes->get('request_id'), 'file' => basename($e->getFile()), 'line' => $e->getLine()]);

            return false;
        });
        $exceptions->respond(function (Response $response) {
            if (request()->is('api/*')) {
                $response->headers->set('X-Request-ID', (string) request()->attributes->get('request_id'));
                $response->headers->set('Cache-Control', 'private, no-store');
                $response->headers->set('X-Content-Type-Options', 'nosniff');
                $response->headers->set('X-Frame-Options', 'DENY');
                $response->headers->set('Referrer-Policy', 'no-referrer');
            }

            return $response;
        });
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
        $exceptions->render(function (Throwable $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }
            $status = $e instanceof ValidationException ? 422
                : ($e instanceof AuthenticationException ? 401
                : ($e instanceof AuthorizationException ? 403
                : ($e instanceof ModelNotFoundException ? 404
                : ($e instanceof HttpExceptionInterface ? $e->getStatusCode() : 500))));

            $uniqueConflict = $e instanceof UniqueConstraintViolationException;
            $status = $uniqueConflict ? 409 : $status;
            $message = $uniqueConflict ? 'A record with this identifier already exists.' : $e->getMessage();

            return response()->json(['data' => null, 'meta' => ['request_id' => $request->attributes->get('request_id')], 'errors' => [['code' => (string) $status, 'message' => $status >= 500 ? 'Unable to complete this request.' : $message]], 'error' => [
                'code' => match ($status) {
                    401 => 'UNAUTHENTICATED',403 => 'FORBIDDEN',404 => 'NOT_FOUND',409 => 'CONFLICT',422 => 'VALIDATION_FAILED',429 => 'RATE_LIMITED',503 => 'INTEGRATION_DISABLED',default => 'REQUEST_FAILED'
                },
                'message' => $status >= 500 ? ($status === 503 ? 'This integration is not enabled.' : 'Unable to complete this request.') : $message,
                'fields' => $e instanceof ValidationException ? $e->errors() : (object) [],
                'request_id' => $request->attributes->get('request_id'),
            ]], $status);
        });
    })->create();
