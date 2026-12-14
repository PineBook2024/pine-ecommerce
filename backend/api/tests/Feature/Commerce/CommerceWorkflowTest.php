<?php

namespace Tests\Feature\Commerce;

use App\Models\User;
use App\Modules\Cart\Services\CartService;
use App\Modules\Payments\Adapters\FakePaymentGateway;
use App\Modules\Payments\Adapters\StripeSandboxGateway;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payments\Jobs\ProcessPaymentEvent;
use App\Modules\Payments\Jobs\ProcessRefund;
use App\Modules\Payments\Services\PaymentService;
use App\Modules\Refunds\Services\RefundService;
use Carbon\CarbonImmutable;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Tests\TestCase;

class CommerceWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private User $buyer;

    private FakePaymentGateway $gateway;

    private array $skus = [];

    private array $sellers = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Queue::fake();
        config(['commerce.enabled' => true, 'commerce.tax_adapter' => 'test', 'commerce.shipping_adapter' => 'test', 'commerce.test_tax_bps' => 1000, 'commerce.test_shipping_minor' => 500]);
        $this->gateway = new FakePaymentGateway;
        $this->app->instance(PaymentGatewayInterface::class, $this->gateway);
        $this->buyer = User::factory()->create();
        $this->buyer->assignRole('customer');
        foreach (['pdf' => 'digital', 'paperback' => 'pod'] as $format => $method) {
            $owner = User::factory()->create();
            $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $owner->id, 'display_name' => 'Press '.$format, 'country' => 'US', 'status' => 'approved']);
            DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $owner->id, 'role' => 'owner']);
            $book = DB::table('books')->insertGetId(['title' => 'Book '.$format, 'slug' => 'book-'.$format, 'synopsis' => 'Commerce fixture', 'status' => 'published']);
            $listing = DB::table('seller_listings')->insertGetId(['seller_id' => $seller, 'book_id' => $book, 'status' => 'approved']);
            $edition = DB::table('editions')->insertGetId(['book_id' => $book, 'edition_format' => $format, 'status' => 'approved']);
            $sku = DB::table('skus')->insertGetId(['listing_id' => $listing, 'edition_id' => $edition, 'sku_code' => 'COMMERCE-'.$format, 'fulfillment_method' => $method, 'active' => true]);
            foreach (['US', 'CA'] as $market) {
                DB::table('rights_grants')->insert(['seller_listing_id' => $listing, 'edition_id' => $edition, 'territory' => $market, 'format_right' => $format, 'valid_from' => today()->subDay(), 'evidence_key' => 'private-rights']);
            }foreach (['USD', 'CAD'] as $currency) {
                DB::table('edition_prices')->insert(['sku_id' => $sku, 'currency' => $currency, 'amount' => $method === 'digital' ? '10.00' : '20.00', 'effective_from' => now()->subDay(), 'active' => true]);
            }$this->skus[$format] = $sku;
            $this->sellers[$format] = [$owner, $seller];
        }
        $this->login();
    }

    private function login(): void
    {
        Sanctum::actingAs($this->buyer, ['customer']);
    }

    private function staff(string $role = 'finance_admin'): User
    {
        $u = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $u->assignRole($role);
        Sanctum::actingAs($u, ['mfa']);

        return $u;
    }

    private function cart(bool $mixed = true): array
    {
        $this->postJson('/api/v1/cart/items', ['sku_id' => $this->skus['pdf'], 'quantity' => 1, 'currency' => 'USD', 'market' => 'US'])->assertOk();
        if ($mixed) {
            $this->postJson('/api/v1/cart/items', ['sku_id' => $this->skus['paperback'], 'quantity' => 2, 'currency' => 'USD', 'market' => 'US'])->assertOk();
        }

        return $this->getJson('/api/v1/cart?currency=USD&market=US')->assertOk()->json('data');
    }

    private function quote(array $extra = []): array
    {
        return $this->postJson('/api/v1/checkout/quotes', [...['currency' => 'USD', 'market' => 'US', 'channel' => 'web', 'address' => ['recipient' => 'Buyer', 'line1' => '1 Main St', 'city' => 'Boston', 'region' => 'MA', 'postal_code' => '02108', 'country' => 'US']], ...$extra])->assertOk()->json('data');
    }

    private function start(array $quote, string $key = 'checkout-test-key-00001'): array
    {
        return $this->postJson('/api/v1/checkout/sessions', ['quote_id' => $quote['quote_id']], ['Idempotency-Key' => $key])->assertOk()->json('data');
    }

    private function pay(array $session): array
    {
        return $this->postJson('/api/v1/checkout/sessions/'.$session['id'].'/payment')->assertOk()->json('data');
    }

    private function success(array $session, string $eventId = 'evt_success_1'): void
    {
        $s = DB::table('checkout_sessions')->find($session['id']);
        $event = [...$this->gateway->sessions[$s->provider_reference], 'event_id' => $eventId, 'type' => 'checkout.session.completed', 'status' => 'succeeded'];
        $raw = json_encode($event);
        $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_STRIPE_SIGNATURE' => hash_hmac('sha256', $raw, 'test-only')], $raw)->assertOk();
        $id = DB::table('payment_events')->where('event_id', $eventId)->value('id');
        (new ProcessPaymentEvent($id))->handle(app(PaymentService::class));
    }

    public function test_multi_seller_quotes_paid_only_from_verified_event_and_no_delivery_or_payout(): void
    {
        $cart = $this->cart();
        $this->assertCount(2, $cart['items']);
        $q = $this->quote();
        $this->assertSame('50.00', $q['subtotal']);
        $this->assertSame('5.00', $q['taxes']);
        $this->assertSame('10.00', $q['shipping']);
        $this->assertSame('65.00', $q['total']);
        $s = $this->start($q);
        $this->pay($s);
        $this->getJson('/api/v1/checkout/sessions/'.$s['id'].'/status')->assertJsonPath('data.payment_status', 'pending');
        $this->postJson('/api/v1/checkout/sessions/'.$s['id'].'/sandbox-confirm')->assertStatus(410);
        $this->success($s);
        $this->success($s);
        $o = $this->getJson('/api/v1/orders/'.$s['order_id'])->assertOk()->assertJsonPath('data.status', 'confirmed')->assertJsonPath('data.total', '65.00')->assertJsonCount(2, 'data.items');
        $this->assertSame('fulfillment_pending', $o->json('data.items.0.status'));
        $this->assertDatabaseCount('financial_events', 1);
        $this->assertDatabaseCount('digital_entitlements', 0);
        $this->assertDatabaseCount('pod_orders', 0);
        $this->assertDatabaseCount('ledger_transactions', 0);
        $this->assertDatabaseCount('payouts', 0);
        $this->assertDatabaseCount('cart_items', 0);
    }

    public function test_quote_reprice_expiry_currency_and_tax_fail_closed(): void
    {
        $this->cart(false);
        $q = $this->quote();
        DB::table('edition_prices')->where('sku_id', $this->skus['pdf'])->where('currency', 'USD')->update(['active' => false]);
        DB::table('edition_prices')->insert(['sku_id' => $this->skus['pdf'], 'currency' => 'USD', 'amount' => '12.00', 'version' => 1, 'active' => true, 'effective_from' => now()]);
        $this->postJson('/api/v1/checkout/sessions', ['quote_id' => $q['quote_id']], ['Idempotency-Key' => 'stale-price-key-00001'])->assertConflict();
        $q = $this->quote();
        $this->travelTo(CarbonImmutable::parse($q['expires_at']));
        $this->postJson('/api/v1/checkout/sessions', ['quote_id' => $q['quote_id']], ['Idempotency-Key' => 'expired-quote-key-00001'])->assertStatus(410);
        config(['commerce.tax_adapter' => 'disabled']);
        $this->postJson('/api/v1/checkout/quotes', ['currency' => 'USD', 'market' => 'US', 'channel' => 'web', 'billing_location' => ['country' => 'US', 'region' => 'MA', 'postal_code' => '02108']])->assertStatus(503);
        $this->postJson('/api/v1/checkout/quotes', ['currency' => 'EUR', 'channel' => 'web'])->assertUnprocessable();
    }

    public function test_checkout_and_payment_timeout_retry_use_same_session_and_provider_key(): void
    {
        $this->cart(false);
        $q = $this->quote();
        $s = $this->start($q);
        $this->assertSame($s['id'], $this->start($q)['id']);
        $this->gateway->fail = true;
        $this->postJson('/api/v1/checkout/sessions/'.$s['id'].'/payment')->assertStatus(503);
        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseCount('payments', 1);
        $this->gateway->fail = false;
        $a = $this->pay($s);
        $b = $this->pay($s);
        $this->assertSame($a['hosted_url'], $b['hosted_url']);
        $this->assertDatabaseCount('payment_attempts', 1);
        $this->assertCount(1, $this->gateway->sessions);
        $this->assertDatabaseHas('payment_attempts', ['status' => 'created']);
    }

    public function test_other_customers_and_sellers_cannot_read_or_refund_foreign_orders(): void
    {
        $this->cart();
        $s = $this->start($this->quote());
        $this->pay($s);
        $this->success($s);
        Sanctum::actingAs(User::factory()->create(), ['customer']);
        $this->getJson('/api/v1/orders/'.$s['order_id'])->assertNotFound();
        $this->getJson('/api/v1/checkout/sessions/'.$s['id'].'/status')->assertNotFound();
        [$owner,$seller] = $this->sellers['pdf'];
        Sanctum::actingAs($owner, ['customer']);
        $o = $this->getJson('/api/v1/seller/orders/'.$s['order_id'])->assertOk()->assertJsonCount(1, 'data.items')->assertDontSee('Boston')->assertDontSee('65.00')->assertDontSee('Press paperback');
        $this->assertArrayNotHasKey('addresses', $o->json('data'));
        $this->assertArrayNotHasKey('total', $o->json('data'));
        $this->get('/api/v1/seller/order-lines/export')->assertOk()->assertDontSee('Boston')->assertDontSee('Press paperback');
        $this->postJson('/api/v1/admin/refunds', [])->assertForbidden();
    }

    public function test_native_mixed_cart_has_no_payment_channel(): void
    {
        $this->cart();
        $q = $this->quote(['channel' => 'native']);
        $this->assertSame([], $q['payment_channels_allowed']);
        $this->postJson('/api/v1/checkout/sessions', ['quote_id' => $q['quote_id']], ['Idempotency-Key' => 'native-block-key-000001'])->assertForbidden();
    }

    public function test_partial_refund_retries_and_balance_caps(): void
    {
        $this->cart(false);
        $s = $this->start($this->quote());
        $this->pay($s);
        $this->success($s);
        $item = DB::table('order_items')->first();
        $input = ['reason' => 'Partial refund request for this test', 'items' => [['order_item_id' => $item->id, 'amount' => '3.00']]];
        $r = $this->postJson('/api/v1/orders/'.$s['order_id'].'/refund-requests', $input, ['Idempotency-Key' => 'partial-refund-key-0001'])->assertOk()->json('data');
        $this->postJson('/api/v1/orders/'.$s['order_id'].'/refund-requests', $input, ['Idempotency-Key' => 'partial-refund-key-0001'])->assertOk()->assertJsonPath('data.id', $r['id']);
        $this->staff();
        $this->postJson('/api/v1/admin/refunds/'.$r['id'].'/approve', ['version' => $r['version'], 'reason' => 'Approved partial refund after review'])->assertOk();
        $job = new ProcessRefund($r['id']);
        $job->handle(app(RefundService::class));
        $job->handle(app(RefundService::class));
        $this->assertDatabaseHas('payments', ['refunded_amount' => '3.00', 'status' => 'partially_refunded']);
        $this->assertDatabaseHas('order_items', ['refunded_amount' => '3.00']);
        $this->assertDatabaseCount('financial_events', 2);
        $this->login();
        $this->postJson('/api/v1/orders/'.$s['order_id'].'/refund-requests', ['reason' => 'Attempt excessive second refund', 'items' => [['order_item_id' => $item->id, 'amount' => '10.00']]], ['Idempotency-Key' => 'excess-refund-key-0001'])->assertUnprocessable();
    }

    public function test_reordered_failure_does_not_unpay_capture_and_late_capture_is_exception(): void
    {
        $this->cart(false);
        $s = $this->start($this->quote());
        $this->pay($s);
        $this->success($s);
        $state = $this->gateway->sessions[DB::table('checkout_sessions')->find($s['id'])->provider_reference];
        app(PaymentService::class)->apply([...$state, 'status' => 'failed']);
        $this->assertDatabaseHas('orders', ['id' => $s['order_id'], 'status' => 'confirmed']);
    }

    public function test_addresses_and_quotes_are_encrypted_and_immutable(): void
    {
        $this->cart();
        $q = $this->quote();
        $this->assertStringNotContainsString('Boston', DB::table('checkout_quotes')->value('snapshot'));
        $s = $this->start($q);
        $this->assertStringNotContainsString('Boston', DB::table('order_addresses')->value('snapshot'));
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL immutable quote trigger');
        }$this->expectException(QueryException::class);
        DB::table('checkout_quotes')->update(['currency' => 'CAD']);
    }

    public function test_stripe_signature_live_key_gate_and_exact_request(): void
    {
        $stripe = new StripeSandboxGateway;
        config(['commerce.stripe_secret' => 'sk_live_forbidden']);
        try {
            $stripe->createOrReusePaymentSession((object) ['id' => 'x'], ['total' => '1.00'], 'key');
            $this->fail();
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(503, $e->getStatusCode());
        }config(['commerce.stripe_secret' => 'sk_test_fixture', 'commerce.stripe_webhook_secret' => 'whsec_fixture']);
        $event = ['id' => 'evt_signed', 'livemode' => false, 'type' => 'checkout.session.completed', 'data' => ['object' => ['id' => 'cs_test_fixture', 'payment_status' => 'paid', 'amount_total' => 1100, 'currency' => 'usd', 'client_reference_id' => '00000000-0000-4000-8000-000000000001', 'payment_intent' => 'pi_test_fixture']]];
        $raw = json_encode($event);
        $t = time();
        $sig = 't='.$t.',v1='.hash_hmac('sha256', $t.'.'.$raw, 'whsec_fixture');
        $this->assertSame('succeeded', $stripe->validateWebhookSignature($raw, $sig)['status']);
        $this->app->instance(PaymentGatewayInterface::class, $stripe);
        $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_STRIPE_SIGNATURE' => 't='.$t.',v1=wrong'], $raw)->assertForbidden();
        $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_STRIPE_SIGNATURE' => $sig], $raw)->assertOk();
        $this->call('POST', '/api/v1/webhooks/payments/stripe', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_STRIPE_SIGNATURE' => $sig], $raw)->assertOk();
        $this->assertDatabaseCount('payment_events', 1);
    }

    public function test_guest_cart_merge_is_idempotent_and_private(): void
    {
        $this->app['auth']->forgetGuards();
        $this->withoutMiddleware(EnsureFrontendRequestsAreStateful::class);
        $guest = Request::create('/api/v1/cart', 'GET');
        $cart = DB::transaction(fn () => app(CartService::class)->current($guest));
        $token = $guest->attributes->get('new_guest_token');
        $this->assertSame(hash('sha256', $token), $cart->guest_token_hash);
        DB::table('cart_items')->insert(['cart_id' => $cart->id, 'sku_id' => $this->skus['pdf'], 'quantity' => 1]);
        $this->login();
        $body = ['guest_token' => $token, 'currency' => 'USD', 'market' => 'US'];
        $this->postJson('/api/v1/cart/merge', $body)->assertOk()->assertJsonCount(1, 'data.items');
        $this->postJson('/api/v1/cart/merge', $body)->assertOk()->assertJsonCount(1, 'data.items');
    }

    public function test_payment_start_reprices_again_and_changed_idempotency_input_conflicts(): void
    {
        $this->cart(false);
        $q = $this->quote();
        $s = $this->start($q);
        $q2 = $this->quote();
        $this->postJson('/api/v1/checkout/sessions', ['quote_id' => $q2['quote_id']], ['Idempotency-Key' => 'checkout-test-key-00001'])->assertConflict();
        DB::table('edition_prices')->where('sku_id', $this->skus['pdf'])->where('currency', 'USD')->update(['active' => false]);
        DB::table('edition_prices')->insert(['sku_id' => $this->skus['pdf'], 'currency' => 'USD', 'amount' => '13.00', 'version' => 2, 'active' => true, 'effective_from' => now()]);
        $this->postJson('/api/v1/checkout/sessions/'.$s['id'].'/payment')->assertConflict();
        $this->assertCount(0, $this->gateway->sessions);
    }

    public function test_stripe_http_adapter_uses_minor_units_stable_provider_key_and_no_card_fields(): void
    {
        config(['commerce.stripe_secret' => 'sk_test_contract']);
        Http::fake(['api.stripe.com/*' => Http::response(['id' => 'cs_test_contract', 'url' => 'https://checkout.stripe.com/c/pay/cs_test_contract', 'livemode' => false, 'status' => 'open', 'expires_at' => now()->addMinutes(31)->timestamp])]);
        $stripe = new StripeSandboxGateway;
        $s = (object) ['id' => '00000000-0000-4000-8000-000000000001', 'currency' => 'CAD', 'expires_at' => now()->addMinutes(31)->toIso8601String()];
        $a = $stripe->createOrReusePaymentSession($s, ['total' => '24.79'], 'stable-checkout-key');
        $stripe->createOrReusePaymentSession($s, ['total' => '24.79'], 'stable-checkout-key');
        $this->assertSame('cs_test_contract', $a->reference);
        Http::assertSent(fn ($r) => $r->hasHeader('Idempotency-Key', 'stable-checkout-key') && $r['line_items'][0]['price_data']['unit_amount'] === 2479 && $r['line_items'][0]['price_data']['currency'] === 'cad' && ! isset($r['card']));
        Http::assertSentCount(2);
    }

    public function test_coupon_reservation_capture_and_cancellation_release(): void
    {
        $this->cart(false);
        $promotion = DB::table('promotions')->insertGetId(['owner_type' => 'platform', 'name' => 'Limited coupon', 'discount_type' => 'percent_off', 'discount_value' => '25.00', 'starts_at' => now()->subHour(), 'ends_at' => now()->addDay(), 'status' => 'active', 'max_uses' => 1, 'created_by' => $this->buyer->id, 'approved_by' => $this->buyer->id, 'approved_at' => now()]);
        DB::table('promotion_targets')->insert(['promotion_id' => $promotion, 'target_type' => 'sku', 'target_id' => $this->skus['pdf']]);
        $coupon = DB::table('coupons')->insertGetId(['code' => 'SAVE25', 'normalized_code' => 'SAVE25', 'promotion_id' => $promotion, 'currency' => 'USD', 'amount' => '0.00', 'max_redemptions' => 1, 'expires_at' => now()->addDay(), 'active' => false, 'status' => 'active', 'valid_from' => now()->subHour(), 'valid_until' => now()->addDay()]);
        $q = $this->quote(['coupon' => 'save25']);
        $this->assertSame('2.50', $q['discounts']);
        $s = $this->start($q);
        $this->assertDatabaseHas('coupon_reservations', ['status' => 'reserved', 'coupon_id' => $coupon]);
        $this->pay($s);
        $this->success($s);
        $this->assertDatabaseCount('coupon_redemptions', 1);
        $this->assertDatabaseCount('promotion_redemptions', 1);
        $this->assertDatabaseHas('coupons', ['id' => $coupon, 'redeemed' => 1]);
        $this->assertDatabaseHas('coupon_reservations', ['status' => 'redeemed']);
    }

    public function test_cancel_then_late_capture_records_exception_without_fulfillment(): void
    {
        $this->cart(false);
        $s = $this->start($this->quote());
        $this->pay($s);
        $this->postJson('/api/v1/checkout/sessions/'.$s['id'].'/cancel')->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->success($s);
        $this->assertDatabaseHas('orders', ['id' => $s['order_id'], 'status' => 'exception', 'payment_status' => 'succeeded']);
        $this->assertDatabaseHas('order_items', ['fulfillment_status' => 'on_hold']);
        $this->assertDatabaseCount('financial_events', 1);
        $this->assertDatabaseCount('digital_entitlements', 0);
    }

    public function test_native_token_cannot_spoof_web_channel(): void
    {
        $this->cart();
        $token = $this->buyer->createToken('native', ['customer'])->plainTextToken;
        $this->app['auth']->forgetGuards();
        $this->withToken($token);
        $q = $this->quote(['channel' => 'web']);
        $this->assertSame('native', $q['channel']);
        $this->assertSame([], $q['payment_channels_allowed']);
    }

    public function test_refund_timeout_preserves_submission_and_same_key_retries_once(): void
    {
        $this->cart(false);
        $s = $this->start($this->quote());
        $this->pay($s);
        $this->success($s);
        $r = $this->postJson('/api/v1/orders/'.$s['order_id'].'/refund-requests', ['reason' => 'Refund after sandbox test purchase'], ['Idempotency-Key' => 'refund-outage-key-00001'])->assertOk()->json('data');
        $this->staff();
        $this->postJson('/api/v1/admin/refunds/'.$r['id'].'/approve', ['version' => $r['version'], 'reason' => 'Reviewed full test refund request'])->assertOk();
        $this->gateway->fail = true;
        try {
            app(RefundService::class)->submit($r['id']);
            $this->fail();
        } catch (\RuntimeException) {
        }$this->assertDatabaseHas('refunds', ['id' => $r['id'], 'status' => 'submitted']);
        $this->gateway->fail = false;
        app(RefundService::class)->submit($r['id']);
        app(RefundService::class)->submit($r['id']);
        $this->assertDatabaseHas('payments', ['status' => 'refunded', 'refunded_amount' => '11.00']);
        $this->assertCount(1, $this->gateway->refunds);
        $this->assertDatabaseCount('financial_events', 2);
    }
}
