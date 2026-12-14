<?php

namespace Tests\Feature\Pricing;

use App\Models\User;
use App\Modules\Pricing\Jobs\ActivateDuePrices;
use App\Modules\Pricing\Jobs\ExpirePromotions;
use App\Modules\Pricing\Jobs\SyncPricingSurfaces;
use App\Modules\Pricing\Services\PricingService;
use Carbon\CarbonImmutable;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PricingWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private int $seller;

    private int $sku;

    private int $book;

    private int $listing;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Queue::fake();
        $this->owner = User::factory()->create();
        $this->owner->assignRole('seller');
        $this->seller = DB::table('sellers')->insertGetId(['owner_user_id' => $this->owner->id, 'display_name' => 'Pricing Press', 'country' => 'US', 'status' => 'approved']);
        DB::table('seller_members')->insert(['seller_id' => $this->seller, 'user_id' => $this->owner->id, 'role' => 'owner', 'member_role' => 'owner', 'membership_status' => 'active']);
        $this->book = DB::table('books')->insertGetId(['slug' => 'pricing-book', 'title' => 'Pricing book', 'synopsis' => 'A pricing fixture', 'status' => 'published']);
        $this->listing = DB::table('seller_listings')->insertGetId(['seller_id' => $this->seller, 'book_id' => $this->book, 'status' => 'approved']);
        $edition = DB::table('editions')->insertGetId(['book_id' => $this->book, 'edition_format' => 'pdf', 'status' => 'approved']);
        $this->sku = DB::table('skus')->insertGetId(['listing_id' => $this->listing, 'edition_id' => $edition, 'sku_code' => 'PRICE-PDF', 'fulfillment_method' => 'digital', 'active' => true]);
        foreach (['US', 'CA'] as $market) {
            DB::table('rights_grants')->insert(['seller_listing_id' => $this->listing, 'edition_id' => $edition, 'territory' => $market, 'format_right' => 'pdf', 'valid_from' => today()->subDay(), 'evidence_key' => 'private-evidence']);
        }
        DB::table('edition_prices')->insert(['sku_id' => $this->sku, 'currency' => 'USD', 'amount' => '10.00', 'active' => true, 'effective_from' => now()->subDay()]);
        $this->asOwner();
    }

    private function asOwner(): void
    {
        Sanctum::actingAs($this->owner, ['customer']);
    }

    private function staff(string $role = 'super_admin'): User
    {
        $u = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $u->assignRole($role);
        Sanctum::actingAs($u, ['mfa']);

        return $u;
    }

    private function draft(string $currency = 'USD', string $amount = '12.34', ?string $date = null): array
    {
        $this->asOwner();

        return $this->postJson('/api/v1/seller/skus/'.$this->sku.'/price-revisions', ['currency' => $currency, 'proposed_amount' => $amount, 'reason' => 'Updated author pricing', 'version' => DB::table('skus')->where('id', $this->sku)->value('price_version'), 'effective_at' => $date, 'change_source' => 'mobile'])->assertOk()->json('data');
    }

    private function submit(array $r): array
    {
        return $this->postJson('/api/v1/seller/price-revisions/'.$r['id'].'/submit', ['version' => $r['version']])->assertOk()->json('data');
    }

    private function approve(array $r): array
    {
        $this->staff();

        return $this->postJson('/api/v1/admin/pricing/revisions/'.$r['id'].'/approve', ['version' => $r['version'], 'reason' => 'Reviewed policy and pricing'])->assertOk()->json('data');
    }

    private function price(string $currency = 'USD'): TestResponse
    {
        return $this->getJson('/api/v1/public/skus/'.$this->sku.'/price?currency='.$currency);
    }

    private function promotion(array $extra = []): array
    {
        return $this->postJson('/api/v1/seller/promotions', [...['name' => 'Reading offer', 'discount_type' => 'percent_off', 'discount_value' => '10.00', 'starts_at' => now()->subMinute()->toIso8601String(), 'ends_at' => now()->addDay()->toIso8601String(), 'targets' => [['target_type' => 'sku', 'target_id' => $this->sku]]], ...$extra])->assertOk()->json('data');
    }

    private function approvePromo(array $p): array
    {
        $this->staff();

        return $this->postJson('/api/v1/admin/promotions/'.$p['id'].'/approve', ['version' => $p['version'], 'reason' => 'Reviewed scope and window'])->assertOk()->json('data');
    }

    public function test_draft_is_private_currencies_independent_and_missing_currency_has_no_fallback(): void
    {
        $usd = $this->draft();
        $this->price()->assertOk()->assertJsonPath('data.effective_price', '10.00')->assertJsonPath('data.display_only', true)->assertJsonPath('data.purchasable', false)->assertDontSee('private-evidence')->assertDontSee('submitted_by');
        $this->price('CAD')->assertOk()->assertJsonPath('data.effective_price', null)->assertJsonPath('data.available_for_currency', false);
        $this->approve($this->submit($usd));
        $this->price()->assertJsonPath('data.effective_price', '12.34');
        $cad = $this->draft('CAD', '17.89');
        $this->approve($this->submit($cad));
        $this->price('CAD')->assertJsonPath('data.effective_price', '17.89');
        $this->price()->assertJsonPath('data.effective_price', '12.34');
        $this->assertDatabaseCount('price_history', 2);
        $this->assertDatabaseCount('edition_prices', 3);
    }

    public function test_tenant_role_mfa_and_policy_guards(): void
    {
        $other = User::factory()->create();
        $other->assignRole('seller');
        $sid = DB::table('sellers')->insertGetId(['owner_user_id' => $other->id, 'display_name' => 'Other', 'country' => 'CA', 'status' => 'approved']);
        DB::table('seller_members')->insert(['seller_id' => $sid, 'user_id' => $other->id, 'role' => 'owner']);
        Sanctum::actingAs($other, ['customer']);
        $this->getJson('/api/v1/seller/skus/'.$this->sku.'/prices')->assertNotFound();
        $this->postJson('/api/v1/seller/skus/'.$this->sku.'/price-revisions', ['currency' => 'USD', 'proposed_amount' => '1.00', 'reason' => 'Foreign edit blocked', 'version' => 0])->assertNotFound();
        $this->postJson('/api/v1/seller/promotions', ['name' => 'Foreign', 'discount_type' => 'percent_off', 'discount_value' => '20.00', 'starts_at' => now()->toIso8601String(), 'ends_at' => now()->addDay()->toIso8601String(), 'targets' => [['target_type' => 'sku', 'target_id' => $this->sku]]])->assertNotFound();
        $this->asOwner();
        $this->putJson('/api/v1/admin/pricing/policies/1', [])->assertForbidden();
        $this->staff('finance_admin');
        $this->getJson('/api/v1/admin/pricing/revisions')->assertForbidden();
        $u = $this->staff();
        Sanctum::actingAs($u, ['customer']);
        $this->getJson('/api/v1/admin/pricing/revisions')->assertForbidden();
    }

    public function test_optimistic_edit_submit_and_decision_are_idempotent(): void
    {
        $r = $this->draft();
        $body = ['version' => 1, 'proposed_amount' => '14.00', 'reason' => 'Corrected author price'];
        $r = $this->patchJson('/api/v1/seller/price-revisions/'.$r['id'], $body)->assertOk()->assertJsonPath('data.version', 2)->json('data');
        $this->patchJson('/api/v1/seller/price-revisions/'.$r['id'], $body)->assertConflict();
        $submitted = $this->submit($r);
        $this->submit($r);
        $this->price()->assertJsonPath('data.effective_price', '10.00');
        $reviewer = $this->staff();
        $body = ['version' => $submitted['version'], 'reason' => 'Reviewed policy and pricing'];
        $this->postJson('/api/v1/admin/pricing/revisions/'.$r['id'].'/approve', $body)->assertOk();
        $this->postJson('/api/v1/admin/pricing/revisions/'.$r['id'].'/approve', $body)->assertOk();
        $this->postJson('/api/v1/admin/pricing/revisions/'.$r['id'].'/reject', $body)->assertConflict();
        $this->assertDatabaseCount('price_history', 1);
        $this->assertDatabaseCount('pricing_sync_events', 1);
        $this->assertSame(1, DB::table('edition_prices')->where('sku_id', $this->sku)->where('currency', 'USD')->where('active', true)->count());
        $this->price()->assertJsonPath('data.effective_price', '14.00');
    }

    public function test_scheduled_activation_boundary_and_retry(): void
    {
        $this->travelTo(now()->startOfSecond());
        $at = now()->addHour();
        $r = $this->approve($this->submit($this->draft('USD', '21.25', $at->toIso8601String())));
        $this->assertSame('scheduled', $r['status']);
        $job = new ActivateDuePrices;
        $job->handle(app(PricingService::class));
        $this->price()->assertJsonPath('data.effective_price', '10.00');
        $this->travelTo($at);
        $job->handle(app(PricingService::class));
        $job->handle(app(PricingService::class));
        $this->price()->assertJsonPath('data.effective_price', '21.25');
        $this->assertDatabaseCount('price_history', 1);
        $this->assertDatabaseCount('pricing_sync_events', 1);
    }

    public function test_rejection_self_review_and_legacy_alias_cannot_publish(): void
    {
        $r = $this->submit($this->draft());
        $this->owner->assignRole('super_admin');
        $this->owner->update(['two_factor_confirmed_at' => now()]);
        Sanctum::actingAs($this->owner, ['mfa']);
        $this->postJson('/api/v1/admin/pricing/revisions/'.$r['id'].'/approve', ['version' => $r['version'], 'reason' => 'Self approval attempt'])->assertForbidden();
        $this->staff();
        $this->postJson('/api/v1/admin/pricing/revisions/'.$r['id'].'/reject', ['version' => $r['version'], 'reason' => 'Price justification insufficient'])->assertOk()->assertJsonPath('data.status', 'rejected');
        $this->price()->assertJsonPath('data.effective_price', '10.00');
        $this->asOwner();
        $this->patchJson('/api/v1/seller/skus/'.$this->sku.'/prices', ['version' => 1, 'currency' => 'USD', 'amount' => '15.00', 'reason' => 'Legacy editor pricing'])->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->price()->assertJsonPath('data.effective_price', '10.00');
    }

    public function test_promotion_rounding_precedence_caps_coupons_and_expiry(): void
    {
        $p = $this->promotion(['discount_value' => '33.33', 'coupon_code' => 'read33']);
        $p = $this->approvePromo($p);
        $this->price()->assertJsonPath('data.effective_price', '10.00');
        $body = ['sku_id' => $this->sku, 'currency' => 'USD', 'coupon' => ' read33 ', 'final_price' => '0.01'];
        $this->postJson('/api/v1/pricing/preview', $body)->assertOk()->assertJsonPath('data.effective_price', '6.67')->assertJsonPath('data.coupon_eligible', true);
        $this->assertDatabaseCount('coupon_redemptions', 0);
        $this->asOwner();
        $fixed = $this->promotion(['name' => 'Priority fixed', 'discount_type' => 'fixed_amount_off', 'discount_value' => '99.00', 'currency' => 'USD', 'priority' => 20]);
        $fixed = $this->approvePromo($fixed);
        $this->price()->assertJsonPath('data.effective_price', '0.00')->assertJsonPath('data.discount_amount', '10.00');
        $this->postJson('/api/v1/admin/pricing/promotions/'.$fixed['id'].'/pause', ['version' => $fixed['version'], 'reason' => 'Paused test promotion'])->assertOk();
        $this->price()->assertJsonPath('data.effective_price', '10.00');
        $this->travelTo(CarbonImmutable::parse($p['ends_at']));
        $this->postJson('/api/v1/pricing/preview', $body)->assertJsonPath('data.effective_price', '10.00');
        (new ExpirePromotions)->handle();
        (new ExpirePromotions)->handle();
        $this->assertDatabaseHas('promotions', ['id' => $p['id'], 'status' => 'expired']);
    }

    public function test_invalid_amounts_currency_and_guardrails(): void
    {
        foreach (['-1.00', '0.00', '1.999', '1e2', '100000000.00'] as $amount) {
            $this->postJson('/api/v1/seller/skus/'.$this->sku.'/price-revisions', ['currency' => 'USD', 'proposed_amount' => $amount, 'reason' => 'Invalid amount test', 'version' => 0])->assertUnprocessable();
        }
        $this->postJson('/api/v1/seller/skus/'.$this->sku.'/price-revisions', ['currency' => 'EUR', 'proposed_amount' => '2.00', 'reason' => 'Unsupported currency', 'version' => 0])->assertUnprocessable();
        $this->price('EUR')->assertUnprocessable();
        $this->postJson('/api/v1/seller/promotions', ['name' => 'Over 100', 'discount_type' => 'percent_off', 'discount_value' => '100.01', 'starts_at' => now()->toIso8601String(), 'ends_at' => now()->addDay()->toIso8601String(), 'targets' => [['target_type' => 'sku', 'target_id' => $this->sku]]])->assertUnprocessable();
        $this->staff();
        $this->putJson('/api/v1/admin/pricing/policies/1', ['version' => 1, 'approval_required' => false, 'effective_from' => now()->toIso8601String(), 'reason' => 'Disable moderation'])->assertUnprocessable();
        $this->putJson('/api/v1/admin/pricing/policies/1', ['version' => 1, 'approval_required' => true, 'min_price' => '20.00', 'max_price' => '50.00', 'effective_from' => now()->subDay()->toIso8601String(), 'reason' => 'Updated price guardrails'])->assertOk();
        $this->asOwner();
        $this->postJson('/api/v1/seller/skus/'.$this->sku.'/price-revisions', ['currency' => 'USD', 'proposed_amount' => '12.00', 'reason' => 'Below minimum bound', 'version' => 0])->assertUnprocessable();
    }

    public function test_cached_price_cannot_survive_suspension_or_rights_expiry(): void
    {
        $this->price()->assertOk();
        DB::table('seller_listings')->where('id', $this->listing)->update(['status' => 'suspended']);
        $this->price()->assertNotFound();
        DB::table('seller_listings')->where('id', $this->listing)->update(['status' => 'approved']);
        DB::table('rights_grants')->where('seller_listing_id', $this->listing)->update(['valid_until' => today()->subDay()]);
        $this->price()->assertNotFound();
    }

    public function test_outbox_retry_is_durable_and_idempotent(): void
    {
        $r = $this->approve($this->submit($this->draft()));
        $event = DB::table('pricing_sync_events')->first();
        config(['pricing.revalidation_url' => 'https://store.example/api/pricing/revalidate', 'pricing.revalidation_token' => 'test-only-token']);
        Http::fake(['*' => Http::sequence()->push([], 503)->push(['ok' => true], 200)]);
        $job = new SyncPricingSurfaces($event->id);
        try {
            $job->handle();
            $this->fail('Expected retryable failure');
        } catch (RequestException) {
        }
        $this->assertDatabaseHas('pricing_sync_events', ['id' => $event->id, 'delivered_at' => null, 'attempts' => 1]);
        $job->handle();
        $job->handle();
        $this->assertSame(2, DB::table('pricing_sync_events')->value('attempts'));
        $this->assertNotNull(DB::table('pricing_sync_events')->value('delivered_at'));
    }

    public function test_postgresql_pricing_audit_and_history_are_immutable(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL triggers');
        }$this->approve($this->submit($this->draft()));
        $this->expectException(QueryException::class);
        DB::table('pricing_audit_events')->update(['event_type' => 'tampered']);
    }

    public function test_all_supported_formats_accept_independent_usd_cad_prices(): void
    {
        foreach (['epub', 'pdf', 'paperback', 'hardcover', 'audiobook'] as $index => $format) {
            $edition = DB::table('editions')->insertGetId(['book_id' => $this->book, 'edition_format' => $format, 'status' => 'approved']);
            $this->sku = DB::table('skus')->insertGetId(['listing_id' => $this->listing, 'edition_id' => $edition, 'sku_code' => 'FORMAT-'.$index, 'fulfillment_method' => in_array($format, ['paperback', 'hardcover'], true) ? 'pod' : 'digital', 'active' => true]);
            foreach (['US', 'CA'] as $market) {
                DB::table('rights_grants')->insert(['seller_listing_id' => $this->listing, 'edition_id' => $edition, 'territory' => $market, 'format_right' => $format, 'valid_from' => today()->subDay(), 'evidence_key' => 'private-format']);
            }
            foreach (['USD' => '12.35', 'CAD' => '18.79'] as $currency => $amount) {
                $this->approve($this->submit($this->draft($currency, $amount)));
                $this->price($currency)->assertOk()->assertJsonPath('data.format', $format)->assertJsonPath('data.effective_price', $amount);
            }
        }
    }

    public function test_equal_priority_and_explicit_stacking_are_deterministic(): void
    {
        $a = $this->approvePromo($this->promotion(['name' => 'First 10 percent', 'discount_value' => '10.00']));
        $this->asOwner();
        $b = $this->approvePromo($this->promotion(['name' => 'Second 50 percent', 'discount_value' => '50.00']));
        $this->price()->assertJsonPath('data.effective_price', '9.00')->assertJsonPath('data.applicable_promotion_ids', [$a['id']]);
        DB::table('promotions')->where('id', $a['id'])->update(['stacking_rule' => 'stack']);
        // A campaign that did not opt into stacking cannot be stacked after another.
        $this->price()->assertJsonPath('data.effective_price', '9.00');
        DB::table('promotions')->where('id', $b['id'])->update(['stacking_rule' => 'stack']);
        $this->price()->assertJsonPath('data.effective_price', '4.50');
    }

    public function test_scheduled_price_cancels_when_reviewer_or_policy_becomes_ineligible(): void
    {
        $at = now()->addHour();
        $r = $this->approve($this->submit($this->draft('USD', '22.00', $at->toIso8601String())));
        DB::table('users')->where('id', $r['decided_by'])->update(['status' => 'suspended']);
        $this->travelTo($at);
        (new ActivateDuePrices)->handle(app(PricingService::class));
        $this->assertDatabaseHas('price_revisions', ['id' => $r['id'], 'status' => 'cancelled']);
        $this->assertDatabaseCount('price_history', 0);
        $this->price()->assertJsonPath('data.effective_price', '10.00');
    }

    public function test_active_price_constraint_rejects_competing_publication(): void
    {
        $this->expectException(QueryException::class);
        DB::table('edition_prices')->insert(['sku_id' => $this->sku, 'currency' => 'USD', 'amount' => '1.00', 'effective_from' => now(), 'active' => true]);
    }

    public function test_coupon_normalization_uniqueness_and_usage_preview_does_not_redeem(): void
    {
        $p = $this->promotion(['coupon_code' => 'ReadMore', 'per_customer_limit' => 1, 'max_uses' => 5]);
        $this->assertDatabaseHas('coupons', ['normalized_code' => 'READMORE', 'active' => false, 'redeemed' => 0]);
        $this->approvePromo($p);
        $this->asOwner();
        $this->postJson('/api/v1/pricing/preview', ['sku_id' => $this->sku, 'currency' => 'USD', 'coupon' => ' readmore '])->assertOk()->assertJsonPath('data.effective_price', '9.00');
        $this->assertDatabaseCount('coupon_redemptions', 0);
        $this->postJson('/api/v1/seller/promotions', ['name' => 'Duplicate code', 'discount_type' => 'percent_off', 'discount_value' => '5.00', 'starts_at' => now()->toIso8601String(), 'ends_at' => now()->addDay()->toIso8601String(), 'coupon_code' => 'readmore', 'targets' => [['target_type' => 'sku', 'target_id' => $this->sku]]])->assertConflict();
        $this->assertDatabaseCount('promotions', 1);
    }

    public function test_public_contract_headers_and_fixed_discount_currency_scope(): void
    {
        $this->getJson('/api/v1/public/books/pricing-book/prices?currency=USD')->assertOk()->assertJsonPath('data.0.effective_price', '10.00');
        $this->getJson('/api/v1/public/books/unknown-book/prices?currency=USD')->assertNotFound();
        $cad = $this->draft('CAD', '15.00');
        $this->approve($this->submit($cad));
        $this->asOwner();
        $this->approvePromo($this->promotion(['discount_type' => 'fixed_amount_off', 'discount_value' => '2.25', 'currency' => 'CAD', 'max_discount' => '1.50']));
        $this->price('CAD')->assertJsonPath('data.effective_price', '13.50');
        $price = $this->price()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('data.effective_price', '10.00');
        $schema = json_decode(file_get_contents(base_path('../../packages/api-contract/openapi.json')), true);
        foreach ($schema['components']['schemas']['DisplayPrice']['required'] as $property) {
            $this->assertArrayHasKey($property, $price->json('data'));
        }$this->assertSame((string) $price->json('data.price_version'), $price->headers->get('X-Price-Version'));
    }
}
