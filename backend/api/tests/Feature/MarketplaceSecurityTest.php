<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Checkout\Services\CheckoutService;
use App\Modules\Ledger\Services\LedgerService;
use App\Shared\Money;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MarketplaceSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        config(['marketplace.sandbox_checkout' => true, 'marketplace.sandbox_webhook_secret' => 'test-secret']);
        Storage::fake('local');
    }

    private function seller(): array
    {
        $user = User::factory()->create();
        $user->assignRole('seller');
        $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $user->id, 'display_name' => 'Test seller', 'country' => 'US', 'status' => 'approved', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $user->id, 'role' => 'owner']);

        return [$user, $seller];
    }

    private function book(int $seller, string $status = 'approved', string $method = 'digital'): array
    {
        $book = DB::table('books')->insertGetId(['slug' => 'book-'.uniqid(), 'title' => 'Test book', 'synopsis' => 'A test book', 'status' => $status === 'approved' ? 'published' : 'draft', 'created_at' => now(), 'updated_at' => now()]);
        $listing = DB::table('seller_listings')->insertGetId(['seller_id' => $seller, 'book_id' => $book, 'status' => $status, 'created_at' => now(), 'updated_at' => now()]);
        $edition = DB::table('editions')->insertGetId(['book_id' => $book, 'edition_format' => $method === 'pod' ? 'paperback' : 'pdf', 'status' => 'published']);
        $sku = DB::table('skus')->insertGetId(['listing_id' => $listing, 'edition_id' => $edition, 'sku_code' => uniqid('sku'), 'fulfillment_method' => $method, 'active' => true, 'price_version' => 0]);
        foreach (['US', 'CA'] as $territory) {
            DB::table('rights_grants')->insert(['seller_listing_id' => $listing, 'edition_id' => $edition, 'territory' => $territory, 'format_right' => $method === 'pod' ? 'paperback' : 'pdf', 'valid_from' => today()->subDay(), 'evidence_key' => 'test-rights']);
        }
        foreach (['USD', 'CAD'] as $currency) {
            DB::table('edition_prices')->insert(['sku_id' => $sku, 'currency' => $currency, 'amount' => '10.00', 'active' => true, 'effective_from' => now()]);
        }
        Storage::disk('local')->put('master-'.$edition, '%PDF-1.4 synthetic fixture');
        DB::table('edition_files')->insert(['edition_id' => $edition, 'file_role' => 'master', 'private_storage_key' => 'master-'.$edition, 'hash' => hash('sha256', 'fixture'), 'mime' => 'application/pdf', 'size' => 27, 'scanning_status' => 'clean', 'version' => 1]);

        return compact('book', 'listing', 'edition', 'sku');
    }

    private function customer(): User
    {
        $user = User::factory()->create();
        $user->assignRole('customer');
        Sanctum::actingAs($user, ['customer']);

        return $user;
    }

    private function cart(User $user, int $sku): void
    {
        DB::table('carts')->insertOrIgnore(['user_id' => $user->id, 'currency' => 'USD']);
        $cart = DB::table('carts')->where('user_id', $user->id)->where('currency', 'USD')->first();
        DB::table('cart_items')->insert(['cart_id' => $cart->id, 'sku_id' => $sku, 'quantity' => 1]);
    }

    private function checkoutSession(User $user): object
    {
        return app(CheckoutService::class)->session($user->id, ['currency' => 'USD', 'country' => 'US', 'channel' => 'web', 'address' => ['recipient' => 'Test', 'line1' => '1 Main', 'city' => 'Boston', 'region' => 'MA', 'postal_code' => '02108', 'country' => 'US']], 'test-key-'.str_repeat('a', 20));
    }

    public function test_health_contract_and_guest_access(): void
    {
        $this->getJson('/api/v1/health')->assertOk()->assertJsonPath('data.status', 'ok');
        $this->getJson('/api/v1/orders')->assertUnauthorized()->assertJsonStructure(['error' => ['code', 'message', 'fields', 'request_id']]);
        $this->getJson('/api/v1/seller/books')->assertUnauthorized();
    }

    public function test_customer_cannot_access_seller_or_admin(): void
    {
        $this->customer();
        $this->getJson('/api/v1/seller/books')->assertForbidden();
        $this->getJson('/api/v1/admin/dashboard')->assertForbidden();
    }

    public function test_seller_tenant_boundaries_and_suspension(): void
    {
        [$a,$sa] = $this->seller();
        [, $sb] = $this->seller();
        $book = $this->book($sb);
        Sanctum::actingAs($a, ['customer']);
        $this->getJson('/api/v1/seller/books/'.$book['listing'])->assertNotFound();
        $this->patchJson('/api/v1/seller/skus/'.$book['sku'].'/prices', ['currency' => 'USD', 'amount' => '1.00', 'version' => 0])->assertNotFound();
        $this->withHeader('X-Seller-ID', (string) $sb)->getJson('/api/v1/seller/books')->assertNotFound();
        DB::table('sellers')->where('id', $sa)->update(['status' => 'suspended']);
        $this->withHeader('X-Seller-ID', (string) $sa)->getJson('/api/v1/seller/books')->assertNotFound();
    }

    public function test_unapproved_book_is_not_public_and_private_keys_never_leak(): void
    {
        [, $seller] = $this->seller();
        $draft = $this->book($seller, 'draft');
        $published = $this->book($seller);
        $this->getJson('/api/v1/books')->assertOk()->assertJsonCount(1, 'data')->assertDontSee('private_storage_key')->assertDontSee('test-rights');
        $slug = DB::table('books')->where('id', $draft['book'])->value('slug');
        $this->getJson('/api/v1/books/'.$slug)->assertNotFound();
        $this->getJson('/api/v1/books/'.$published['book'].'/editions?currency=CAD')->assertOk()->assertJsonPath('data.0.currency', 'CAD');
    }

    public function test_price_update_history_optimistic_lock_and_validation(): void
    {
        [$user,$seller] = $this->seller();
        $book = $this->book($seller);
        Sanctum::actingAs($user, ['customer']);
        $url = '/api/v1/seller/skus/'.$book['sku'].'/prices';
        $this->patchJson($url, ['currency' => 'USD', 'amount' => '12.35', 'version' => 0, 'reason' => 'Updated published price'])->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->patchJson($url, ['currency' => 'USD', 'amount' => '12.99', 'version' => 0, 'reason' => 'Concurrent stale edit'])->assertConflict();
        $this->patchJson($url, ['currency' => 'USD', 'amount' => '-1', 'version' => 1])->assertUnprocessable();
        $this->assertDatabaseCount('price_history', 0);
        $this->assertDatabaseHas('price_revisions', ['sku_id' => $book['sku'], 'proposed_amount' => '12.35', 'status' => 'submitted']);
        $this->assertSame(1, DB::table('edition_prices')->where('sku_id', $book['sku'])->where('currency', 'USD')->where('active', true)->count());
    }

    public function test_mixed_seller_checkout_is_idempotent_and_balanced(): void
    {
        [, $a] = $this->seller();
        [, $b] = $this->seller();
        $digital = $this->book($a);
        $print = $this->book($b, 'approved', 'pod');
        $customer = $this->customer();
        $this->cart($customer, $digital['sku']);
        $this->cart($customer, $print['sku']);
        $session = $this->checkoutSession($customer);
        $service = app(CheckoutService::class);
        $order = $service->settle($session->id, 'event-1', $customer->id);
        $again = $service->settle($session->id, 'event-1', $customer->id);
        $this->assertSame($order->id, $again->id);
        $this->assertDatabaseCount('orders', 1);
        $this->assertDatabaseCount('digital_entitlements', 1);
        $this->assertDatabaseCount('pod_orders', 1);
        $this->assertDatabaseHas('pod_orders', ['status' => 'blocked']);
        $this->assertEquals(25, $order->total);
        foreach (DB::table('ledger_transactions')->get() as $tx) {
            $entries = DB::table('ledger_entries')->where('transaction_id', $tx->id)->get();
            $this->assertSame($entries->sum(fn ($e) => Money::minor((string) $e->debit)), $entries->sum(fn ($e) => Money::minor((string) $e->credit)));
        }
        $this->assertSame(900, app(LedgerService::class)->balance($a, 'USD'));
    }

    public function test_checkout_snapshot_and_idempotency_key_conflict(): void
    {
        [$sellerUser,$seller] = $this->seller();
        $book = $this->book($seller);
        $user = $this->customer();
        $this->cart($user, $book['sku']);
        $session = $this->checkoutSession($user);
        DB::table('edition_prices')->where('sku_id', $book['sku'])->update(['amount' => '20.00']);
        $order = app(CheckoutService::class)->settle($session->id, 'event-2', $user->id);
        $this->assertEquals(10, $order->total);
        $this->postJson('/api/v1/checkout/sessions', ['currency' => 'CAD', 'country' => 'CA', 'channel' => 'web'], ['Idempotency-Key' => 'test-key-'.str_repeat('a', 20)])->assertUnprocessable();
    }

    public function test_rights_and_native_digital_restrictions(): void
    {
        [, $seller] = $this->seller();
        $book = $this->book($seller);
        $user = $this->customer();
        $this->cart($user, $book['sku']);
        $this->postJson('/api/v1/checkout/quote', ['currency' => 'USD', 'country' => 'US', 'channel' => 'native'])->assertUnprocessable();
        DB::table('rights_grants')->where('edition_id', $book['edition'])->delete();
        $this->postJson('/api/v1/checkout/quote', ['currency' => 'USD', 'country' => 'US', 'channel' => 'web'])->assertUnprocessable();
    }

    public function test_download_owner_revocation_and_one_time_signature(): void
    {
        [, $seller] = $this->seller();
        $book = $this->book($seller);
        $user = $this->customer();
        $this->cart($user, $book['sku']);
        $session = $this->checkoutSession($user);
        app(CheckoutService::class)->settle($session->id, 'event-3', $user->id);
        $entitlement = DB::table('digital_entitlements')->first();
        $url = $this->postJson('/api/v1/library/'.$entitlement->id.'/download')->assertOk()->json('data.url');
        $this->get($url)->assertOk();
        $this->getJson($url)->assertForbidden();
        $other = $this->customer();
        $this->postJson('/api/v1/library/'.$entitlement->id.'/download')->assertNotFound();
        Sanctum::actingAs($user, ['customer']);
        DB::table('digital_entitlements')->where('id', $entitlement->id)->update(['status' => 'revoked']);
        $this->postJson('/api/v1/library/'.$entitlement->id.'/download')->assertNotFound();
    }

    public function test_admin_requires_mfa_and_finance_permission(): void
    {
        $admin = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $admin->assignRole('moderator');
        Sanctum::actingAs($admin, ['customer']);
        $this->getJson('/api/v1/admin/dashboard')->assertForbidden();
        Sanctum::actingAs($admin, ['mfa']);
        $this->getJson('/api/v1/admin/dashboard')->assertOk();
        $this->getJson('/api/v1/admin/payments')->assertForbidden();
    }

    public function test_forged_webhook_is_rejected_and_live_integrations_disabled(): void
    {
        $this->postJson('/api/v1/webhooks/payments/sandbox', [])->assertStatus(503);
        $this->postJson('/api/v1/webhooks/payments/stripe', [])->assertStatus(503);
        $this->postJson('/api/v1/webhooks/pod/lulu', [])->assertStatus(503);
    }

    public function test_refund_reverses_ledger_revokes_access_and_is_idempotent(): void
    {
        [, $seller] = $this->seller();
        $book = $this->book($seller);
        $user = $this->customer();
        $this->cart($user, $book['sku']);
        $session = $this->checkoutSession($user);
        $order = app(CheckoutService::class)->settle($session->id, 'refund-event', $user->id);
        $refund = $this->postJson('/api/v1/orders/'.$order->id.'/refund-requests', ['reason' => 'Please refund my test purchase.'])->assertOk()->json('data.id');
        $admin = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $admin->assignRole('finance_admin');
        Sanctum::actingAs($admin, ['mfa']);
        $url = '/api/v1/admin/refunds/'.$refund.'/approve';
        $this->postJson($url, ['password' => 'password'])->assertOk();
        $this->postJson($url, ['password' => 'password'])->assertOk();
        $this->assertDatabaseCount('refund_items', 1);
        $this->assertDatabaseHas('digital_entitlements', ['status' => 'revoked']);
        $this->assertSame(0, app(LedgerService::class)->balance($seller, 'USD'));
    }

    public function test_unbalanced_ledger_is_rejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        app(LedgerService::class)->post('invalid', 'USD', [['type' => 'cash', 'debit' => 100, 'credit' => 0], ['type' => 'commission', 'debit' => 0, 'credit' => 99]]);
    }

    public function test_native_token_cannot_bypass_digital_restriction_with_web_channel(): void
    {
        [, $seller] = $this->seller();
        $book = $this->book($seller);
        $user = User::factory()->create();
        $user->assignRole('customer');
        $this->cart($user, $book['sku']);
        $token = $user->createToken('native', ['customer'])->plainTextToken;
        $this->withToken($token)->postJson('/api/v1/checkout/quote', ['currency' => 'USD', 'country' => 'US', 'channel' => 'web'])->assertUnprocessable();
    }
}
