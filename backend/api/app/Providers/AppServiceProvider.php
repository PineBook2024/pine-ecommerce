<?php

namespace App\Providers;

use App\Models\User;
use App\Modules\Catalog\Models\Listing;
use App\Modules\Checkout\Contracts\ShippingQuoteInterface;
use App\Modules\Checkout\Contracts\TaxQuoteInterface;
use App\Modules\Checkout\Services\TestQuoteAdapter;
use App\Modules\Payments\Adapters\StripeSandboxGateway;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payouts\Adapters\MockPayoutAdapter;
use App\Modules\Payouts\Contracts\PayoutAdapter;
use App\Modules\Pricing\Contracts\PriceRepositoryInterface;
use App\Modules\Pricing\Contracts\PriceResolverInterface;
use App\Modules\Pricing\Models\PriceRevision;
use App\Modules\Pricing\Models\Promotion;
use App\Modules\Pricing\Policies\PriceRevisionPolicy;
use App\Modules\Pricing\Policies\PromotionPolicy;
use App\Modules\Pricing\Services\PriceRepository;
use App\Modules\Pricing\Services\PriceResolver;
use App\Modules\PrintOnDemand\Adapters\MockPodAdapter;
use App\Modules\PrintOnDemand\Contracts\PodAdapter;
use App\Policies\ListingPolicy;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(PayoutAdapter::class, MockPayoutAdapter::class);
        $this->app->bind(PodAdapter::class, MockPodAdapter::class);
        $this->app->bind(PaymentGatewayInterface::class, StripeSandboxGateway::class);
        $this->app->bind(TaxQuoteInterface::class, TestQuoteAdapter::class);
        $this->app->bind(ShippingQuoteInterface::class, TestQuoteAdapter::class);
        $this->app->bind(PriceResolverInterface::class, PriceResolver::class);
        $this->app->bind(PriceRepositoryInterface::class, PriceRepository::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Queue::looping(fn () => Cache::put('operations:worker_at', time(), 300));
        RateLimiter::for('download', fn (Request $r) => Limit::perMinute(10)->by('download:'.$r->user()?->id));
        Gate::policy(PriceRevision::class, PriceRevisionPolicy::class);
        Gate::policy(Promotion::class, PromotionPolicy::class);
        RateLimiter::for('commerce', fn (Request $r) => Limit::perMinute($r->isMethod('GET') ? 120 : 30)->by('commerce:'.($r->user('sanctum')?->id ?? $r->ip())));
        RateLimiter::for('pricing-write', fn (Request $r) => Limit::perMinute($r->isMethod('GET') ? 180 : 30)->by(($r->isMethod('GET') ? 'pricing-read:' : 'pricing-write:').$r->user()?->id));
        RateLimiter::for('pricing-preview', fn (Request $r) => Limit::perMinute(60)->by('pricing-preview:'.$r->ip()));
        RateLimiter::for('catalog-upload', fn (Request $request) => Limit::perMinute(20)->by('catalog-upload:'.$request->user()?->id));
        RateLimiter::for('catalog-submit', fn (Request $request) => Limit::perMinute(10)->by('catalog-submit:'.$request->user()?->id));
        Gate::policy(Listing::class, ListingPolicy::class);
        RateLimiter::for('auth-write', function (Request $request) {
            return [Limit::perMinute(10)->by($request->ip().':'.hash('sha256', strtolower((string) $request->input('email')))), Limit::perMinute(120)->by('auth-ip:'.$request->ip())];
        });
        ResetPassword::createUrlUsing(function ($user, string $token) {
            return rtrim(config('app.frontend_url'), '/').'/reset-password?'.http_build_query(['token' => $token, 'email' => $user->email]);
        });
        VerifyEmail::createUrlUsing(function (User $user): string {
            $path = URL::temporarySignedRoute('verification.callback', now()->addMinutes(60), ['id' => $user->id, 'hash' => sha1($user->email)], absolute: false);

            return rtrim((string) config('app.url'), '/').$path;
        });
        VerifyEmail::toMailUsing(function (User $user, string $verificationUrl): MailMessage {
            return (new MailMessage)->subject('Verify your Book Marketplace account')->line('Confirm your email address to continue.')->action('Verify email', $verificationUrl);
        });
    }
}
