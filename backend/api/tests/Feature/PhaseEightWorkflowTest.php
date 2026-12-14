<?php

namespace Tests\Feature;

use App\Models\User;
use App\Shared\Audit;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PhaseEightWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Storage::fake('local');
        $this->staff = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $this->staff->assignRole('super_admin');
        Sanctum::actingAs($this->staff, ['mfa']);
    }

    private function draft(): array
    {
        return $this->postJson('/api/v1/admin/content/pages', ['slug' => 'policy-eight', 'title' => 'Policy eight', 'content' => 'Plain text <script>alert(1)</script>', 'meta_description' => 'Approved marketplace information'])->assertOk()->json('data');
    }

    public function test_drafts_are_private_and_scheduled_revisions_do_not_replace_current_page_early(): void
    {
        $d = $this->draft();
        $this->getJson('/api/v1/pages/policy-eight')->assertNotFound();
        $published = $this->postJson('/api/v1/admin/content/revisions/'.$d['revision']['id'].'/publish', ['version' => 1])->assertOk()->json('data');
        $this->getJson('/api/v1/pages/policy-eight')->assertOk()->assertJsonPath('data.title', 'Policy eight');
        $next = $this->postJson('/api/v1/admin/content/pages/'.$d['page']['id'].'/drafts', ['version' => $published['page']['version'], 'title' => 'Future policy', 'content' => 'Next text'])->assertOk()->json('data');
        $this->postJson('/api/v1/admin/content/revisions/'.$next['revision']['id'].'/publish', ['version' => $next['page']['version'], 'starts_at' => now()->addDay()->toIso8601String(), 'ends_at' => now()->addDays(3)->toIso8601String()])->assertOk();
        $this->getJson('/api/v1/pages/policy-eight')->assertOk()->assertJsonPath('data.title', 'Policy eight');
        $this->travel(2)->days();
        $this->getJson('/api/v1/pages/policy-eight')->assertOk()->assertJsonPath('data.title', 'Future policy');
        $this->travel(2)->days();
        $this->getJson('/api/v1/pages/policy-eight')->assertNotFound();
    }

    public function test_editor_cannot_publish_or_use_legacy_route_to_bypass_publication_permission(): void
    {
        $editor = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $editor->assignRole('content_editor');
        Sanctum::actingAs($editor, ['mfa']);
        $d = $this->draft();
        $this->postJson('/api/v1/admin/content/revisions/'.$d['revision']['id'].'/publish', ['version' => 1])->assertForbidden();
        $this->postJson('/api/v1/admin/cms', ['slug' => 'legacy-bypass', 'title' => 'Denied', 'content' => 'Denied', 'status' => 'published'])->assertForbidden();
        $this->getJson('/api/v1/admin/operations/overview')->assertForbidden();
    }

    public function test_stale_content_updates_fail_and_archiving_retains_history(): void
    {
        $d = $this->draft();
        $p = $this->postJson('/api/v1/admin/content/revisions/'.$d['revision']['id'].'/publish', ['version' => 1])->assertOk()->json('data');
        $this->postJson('/api/v1/admin/content/pages/'.$d['page']['id'].'/drafts', ['version' => 1, 'title' => 'Stale', 'content' => 'Stale text'])->assertConflict();
        $this->postJson('/api/v1/admin/content/pages/'.$d['page']['id'].'/archive', ['version' => $p['page']['version'], 'reason' => 'Outdated policy archived'])->assertOk();
        $this->getJson('/api/v1/pages/policy-eight')->assertNotFound();
        $this->assertDatabaseCount('content_revisions', 1);
    }

    public function test_published_content_revision_is_database_immutable(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL published-revision trigger.');
        }$d = $this->draft();
        $this->postJson('/api/v1/admin/content/revisions/'.$d['revision']['id'].'/publish', ['version' => 1])->assertOk();
        $this->expectException(QueryException::class);
        DB::table('content_revisions')->where('id', $d['revision']['id'])->update(['content' => 'Rewritten history']);
    }

    private function campaign(array $overrides = []): array
    {
        return [...['name' => 'Launch reading', 'headline' => 'Featured offer', 'body' => 'Explore independent voices.', 'href' => '/books', 'market' => 'CA', 'channel' => 'mobile', 'currency' => 'CAD', 'starts_at' => now()->subHour()->toIso8601String(), 'ends_at' => now()->addDay()->toIso8601String()], ...$overrides];
    }

    public function test_marketing_campaign_requires_publish_scope_and_respects_market_channel_currency_and_pause(): void
    {
        $c = $this->postJson('/api/v1/admin/marketing/campaigns', $this->campaign())->assertOk()->json('data');
        $this->getJson('/api/v1/home?market=CA&channel=mobile&currency=CAD')->assertJsonCount(0, 'data.campaigns');
        $p = $this->postJson('/api/v1/admin/marketing/campaigns/'.$c['id'].'/publish', ['version' => 1])->assertOk()->json('data');
        $this->getJson('/api/v1/home?market=CA&channel=mobile&currency=CAD')->assertJsonCount(1, 'data.campaigns')->assertJsonMissingPath('data.campaigns.0.created_by');
        $this->getJson('/api/v1/home?market=US&channel=web&currency=USD')->assertJsonCount(0, 'data.campaigns');
        $this->postJson('/api/v1/admin/marketing/campaigns/'.$c['id'].'/pause', ['version' => $p['version']])->assertOk();
        $this->getJson('/api/v1/home?market=CA&channel=mobile&currency=CAD')->assertJsonCount(0, 'data.campaigns');
    }

    public function test_unsafe_marketing_links_and_missing_price_promotions_are_rejected(): void
    {
        $this->postJson('/api/v1/admin/marketing/campaigns', $this->campaign(['href' => '//evil/path']))->assertUnprocessable();
        $this->postJson('/api/v1/admin/marketing/campaigns', $this->campaign(['href' => 'javascript:alert(1)']))->assertUnprocessable();
        $this->postJson('/api/v1/admin/marketing/campaigns', $this->campaign(['promotion_id' => 999999]))->assertUnprocessable();
    }

    public function test_preferences_default_off_and_are_scoped_without_outbound_delivery(): void
    {
        $this->getJson('/api/v1/marketing/preferences')->assertOk()->assertJsonPath('data.opted_in', false);
        $this->putJson('/api/v1/marketing/preferences', ['opted_in' => true])->assertOk()->assertJsonPath('data.opted_in', true);
        Sanctum::actingAs(User::factory()->create(), ['customer']);
        $this->getJson('/api/v1/marketing/preferences')->assertJsonPath('data.opted_in', false);
        $this->assertDatabaseCount('marketing_preferences', 1);
    }

    private function captured(string $currency, bool $paid, int $seller): void
    {
        $user = User::factory()->create();
        $book = DB::table('books')->insertGetId(['title' => '=Unsafe spreadsheet title', 'slug' => 'test-'.Str::uuid(), 'status' => 'published', 'synopsis' => 'Fixture']);
        $listing = DB::table('seller_listings')->insertGetId(['seller_id' => $seller, 'book_id' => $book, 'status' => 'approved']);
        $edition = DB::table('editions')->insertGetId(['book_id' => $book, 'edition_format' => 'pdf', 'status' => 'approved']);
        $sku = DB::table('skus')->insertGetId(['listing_id' => $listing, 'edition_id' => $edition, 'sku_code' => 'SKU-'.Str::uuid(), 'fulfillment_method' => 'digital']);
        $session = (string) Str::uuid();
        DB::table('checkout_sessions')->insert(['id' => $session, 'user_id' => $user->id, 'currency' => $currency, 'totals_snapshot' => '{}', 'idempotency_key' => $session, 'request_hash' => hash('sha256', $session)]);
        $order = DB::table('orders')->insertGetId(['order_number' => 'ORDER-'.Str::uuid(), 'checkout_session_id' => $session, 'customer_id' => $user->id, 'currency' => $currency, 'subtotal' => '10.00', 'taxes' => '0.00', 'shipping' => '0.00', 'discounts' => '0.00', 'total' => '10.00', 'payment_status' => $paid ? 'succeeded' : 'pending', 'placed_at' => now(), 'created_at' => now()]);
        DB::table('order_items')->insert(['order_id' => $order, 'seller_id' => $seller, 'sku_id' => $sku, 'edition_id' => $edition, 'snapshot' => json_encode(['book_id' => $book, 'title' => '=Unsafe spreadsheet title', 'format' => 'pdf']), 'quantity' => 1, 'unit_price' => '10.00', 'item_total' => '10.00']);
        DB::table('payments')->insert(['order_id' => $order, 'provider' => 'stripe', 'payment_external_id' => 'pi_'.Str::uuid(), 'amount' => '10.00', 'currency' => $currency, 'status' => $paid ? 'succeeded' : 'pending', 'captured_at' => $paid ? now() : null]);
    }

    public function test_reports_use_verified_captures_and_currency_and_seller_scope_with_safe_csv(): void
    {
        $owner = User::factory()->create();
        $owner->assignRole('seller');
        $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $owner->id, 'display_name' => 'Seller eight', 'country' => 'US', 'status' => 'approved']);
        DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $owner->id, 'role' => 'owner']);
        $this->captured('USD', true, $seller);
        $this->captured('USD', false, $seller);
        $this->captured('CAD', true, $seller);
        $q = 'currency=USD&from='.today()->toDateString().'&to='.today()->toDateString();
        $this->getJson('/api/v1/admin/reporting/sales?'.$q)->assertOk()->assertJsonPath('data.orders', 1)->assertJsonPath('data.totals.gross', '10.00')->assertJsonPath('data.daily.0.orders', 1)->assertJsonPath('data.daily.0.commission_minor', 0);
        $this->getJson('/api/v1/admin/dashboard?'.$q)->assertOk()->assertJsonPath('data.gross', '10.00');
        $this->getJson('/api/v1/admin/reports?'.$q)->assertOk()->assertJsonPath('data.daily.0.orders', 1);
        $csv = $this->get('/api/v1/admin/reporting/sales/export?'.$q)->assertOk()->streamedContent();
        $this->assertStringContainsString("'=Unsafe spreadsheet title", $csv);
        Sanctum::actingAs($owner, ['customer']);
        $this->getJson('/api/v1/seller/reporting/sales?'.$q.'&seller_id=999')->assertOk()->assertJsonPath('data.seller_id', $seller)->assertJsonCount(0, 'data.sellers');
        $this->getJson('/api/v1/admin/reporting/sales?'.$q)->assertForbidden();
    }

    public function test_monitoring_is_staff_mfa_scoped_and_never_reports_live_readiness(): void
    {
        $this->getJson('/api/v1/admin/operations/overview')->assertOk()->assertJsonPath('data.assessment.production_launch', 'blocked_pending_owner_security_provider_and_restore_signoff');
        Sanctum::actingAs($this->staff, ['customer']);
        $this->getJson('/api/v1/admin/operations/overview')->assertForbidden();
        $this->getJson('/api/v1/health/ready')->assertOk()->assertJsonPath('data.ready', true)->assertHeader('X-Frame-Options', 'DENY');
    }

    public function test_nested_sensitive_audit_data_is_redacted_and_operational_events_omit_inputs(): void
    {
        Audit::record('security.test', 'user:'.$this->staff->id, ['nested' => ['password' => 'sensitive', 'email' => 'private@example.test', 'safe' => 'ok'], 'authorization' => 'Bearer abc']);
        $metadata = json_decode(DB::table('audit_events')->where('action', 'security.test')->value('metadata'), true);
        $this->assertSame('[REDACTED]', $metadata['nested']['password']);
        $this->assertSame('ok', $metadata['nested']['safe']);
        $this->getJson('/api/v1/health?password=must-not-log')->assertOk();
        $this->assertStringNotContainsString('must-not-log', json_encode(DB::table('operational_events')->get()));
    }

    public function test_collection_publication_preserves_membership_and_unsafe_legacy_banners_are_filtered(): void
    {
        $books = [];
        foreach (['First', 'Second'] as $title) {
            $books[] = DB::table('books')->insertGetId(['slug' => 'collection-'.Str::uuid(), 'title' => $title, 'synopsis' => 'Fixture', 'status' => 'published']);
        }$c = $this->postJson('/api/v1/admin/content/collections', ['slug' => 'phase-eight-collection', 'title' => 'Collection', 'description' => 'Curated titles', 'published' => false, 'book_ids' => $books])->assertOk()->json('data');
        $this->patchJson('/api/v1/admin/content/collections/'.$c['id'], ['slug' => 'phase-eight-collection', 'title' => 'Collection updated', 'description' => 'Curated titles', 'published' => true, 'book_ids' => $books, 'version' => 1])->assertOk();
        $this->assertSame($books, DB::table('collection_books')->where('collection_id', $c['id'])->orderBy('sort_order')->pluck('book_id')->all());
        DB::table('banners')->insert(['title' => 'Unsafe legacy destination', 'image_url' => 'https://images.example.test/banner.jpg', 'href' => '//unsafe/path', 'status' => 'published', 'starts_at' => now()->subHour()]);
        $this->getJson('/api/v1/home')->assertOk()->assertJsonCount(0, 'data.banners');
    }

    public function test_new_scoped_roles_are_assignable_only_with_existing_access_controls(): void
    {
        $this->staff->forceFill(['password' => Hash::make('PhaseEightRolePassword!')])->save();
        $user = User::factory()->create();
        $this->postJson('/api/v1/admin/users/'.$user->id.'/role', ['role' => 'content_editor', 'password' => 'PhaseEightRolePassword!'])->assertOk();
        $this->assertTrue($user->fresh()->hasRole('content_editor'));
        $this->postJson('/api/v1/admin/users/'.$this->staff->id.'/role', ['role' => 'security_admin', 'password' => 'PhaseEightRolePassword!'])->assertConflict();
    }

    public function test_dashboard_conversion_counts_started_sessions_without_inventing_captured_payments(): void
    {
        $this->getJson('/api/v1/admin/dashboard?currency=USD')->assertOk()
            ->assertJsonPath('data.active_editions', 0)
            ->assertJsonPath('data.conversion_rate', null)
            ->assertJsonPath('data.fulfillment_failure_rate', null);
        foreach (['USD', 'CAD'] as $currency) {
            DB::table('checkout_sessions')->insert(['id' => (string) Str::uuid(), 'user_id' => $this->staff->id, 'totals_snapshot' => '{}', 'currency' => $currency, 'status' => 'completed', 'idempotency_key' => (string) Str::uuid(), 'request_hash' => str_repeat('a', 64), 'created_at' => now(), 'updated_at' => now()]);
        }
        $this->getJson('/api/v1/admin/dashboard?currency=USD&from='.today()->toDateString().'&to='.today()->toDateString())->assertOk()
            ->assertJsonPath('data.checkout_sessions', 1)
            ->assertJsonPath('data.converted_checkouts', 0)
            ->assertJsonPath('data.conversion_rate', 0);
        $this->getJson('/api/v1/admin/dashboard?currency=USD&to='.today()->subDay()->toDateString())->assertOk()
            ->assertJsonPath('data.checkout_sessions', 0)
            ->assertJsonPath('data.conversion_rate', null);
    }
}
