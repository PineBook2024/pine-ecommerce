<?php

namespace Tests\Feature\Fulfillment;

use App\Models\User;
use App\Modules\FileSecurity\Validators\AudioPackageValidator;
use App\Modules\Orders\Jobs\FulfillOrder;
use App\Modules\Orders\Services\FulfillmentService;
use App\Modules\Payments\Adapters\FakePaymentGateway;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payments\Services\PaymentService;
use App\Modules\PrintOnDemand\Contracts\PodAdapter;
use App\Modules\PrintOnDemand\Jobs\ProcessPodEvent;
use App\Modules\PrintOnDemand\Services\PodService;
use App\Modules\Refunds\Services\RefundService;
use App\Shared\Money;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Tests\TestCase;

class FulfillmentWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private User $buyer;

    private array $skus = [];

    private array $owners = [];

    private FakePaymentGateway $gateway;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Queue::fake();
        Storage::fake('local');
        config(['commerce.enabled' => true, 'commerce.tax_adapter' => 'test', 'commerce.shipping_adapter' => 'test', 'fulfillment.pod_mode' => 'mock', 'fulfillment.mock_enabled' => true, 'fulfillment.mock_webhook_secret' => 'test-only-pod-secret-at-least-24']);
        $this->gateway = new FakePaymentGateway;
        $this->app->instance(PaymentGatewayInterface::class, $this->gateway);
        $this->buyer = User::factory()->create();
        $this->buyer->assignRole('customer');
        foreach (['pdf', 'epub', 'audiobook', 'paperback'] as $format) {
            $owner = User::factory()->create();
            $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $owner->id, 'display_name' => 'Publisher '.$format, 'country' => 'US', 'status' => 'approved']);
            DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $owner->id, 'role' => 'owner']);
            $owner->assignRole('seller');
            $this->owners[$format] = $owner;
            $book = DB::table('books')->insertGetId(['title' => 'Fulfillment '.$format, 'slug' => 'fulfillment-'.$format, 'synopsis' => 'Synthetic acceptance title', 'status' => 'published']);
            $listing = DB::table('seller_listings')->insertGetId(['seller_id' => $seller, 'book_id' => $book, 'status' => 'approved']);
            $edition = DB::table('editions')->insertGetId(['book_id' => $book, 'edition_format' => $format, 'status' => 'approved', 'specifications' => json_encode(['binding' => 'paperback', 'trim_width_mm' => 152, 'trim_height_mm' => 229, 'page_count' => 100, 'duration_seconds' => 120, 'chapter_count' => 1])]);
            $sku = DB::table('skus')->insertGetId(['listing_id' => $listing, 'edition_id' => $edition, 'sku_code' => 'FULFILL-'.$format, 'fulfillment_method' => $format === 'paperback' ? 'pod' : 'digital']);
            $this->skus[$format] = $sku;
            foreach (['US', 'CA'] as $territory) {
                DB::table('rights_grants')->insert(['seller_listing_id' => $listing, 'edition_id' => $edition, 'territory' => $territory, 'format_right' => $format, 'valid_from' => today()->subDay(), 'evidence_key' => 'private-evidence']);
            }
            foreach (['USD', 'CAD'] as $c) {
                DB::table('edition_prices')->insert(['sku_id' => $sku, 'currency' => $c, 'amount' => '10.00', 'effective_from' => now()->subDay(), 'active' => true]);
            }
            foreach ($format === 'paperback' ? ['print', 'print_cover'] : ['master'] as $role) {
                $this->file($edition, $role, 1, $format);
            }
        }Sanctum::actingAs($this->buyer, ['customer']);
    }

    private function file(int $edition, string $role, int $version, string $format = 'pdf'): int
    {
        $bytes = $format === 'pdf' || $role !== 'master' ? '%PDF-1.4 synthetic content' : ($format === 'audiobook' ? 'ID3 synthetic audio' : 'PK synthetic EPUB fixture');
        $mime = match ($format) {
            'audiobook' => 'audio/mpeg','epub' => 'application/epub+zip',default => 'application/pdf'
        };
        $key = 'private/'.$edition.'/'.$role.'/'.$version;
        Storage::disk('local')->put($key, $bytes);

        return DB::table('edition_files')->insertGetId(['edition_id' => $edition, 'file_role' => $role, 'private_storage_key' => $key, 'version' => $version, 'hash' => hash('sha256', $bytes), 'mime' => $role === 'master' ? $mime : 'application/pdf', 'size' => strlen($bytes), 'scanning_status' => 'clean', 'validation_status' => 'validated']);
    }

    private function checkout(array $formats = ['pdf', 'paperback']): array
    {
        foreach ($formats as $format) {
            $this->postJson('/api/v1/cart/items', ['sku_id' => $this->skus[$format], 'quantity' => 1, 'currency' => 'USD', 'market' => 'US'])->assertOk();
        }
        $quote = $this->postJson('/api/v1/checkout/quotes', ['currency' => 'USD', 'market' => 'US', 'channel' => 'web', 'address' => ['recipient' => 'Buyer', 'line1' => '1 Main', 'city' => 'Boston', 'region' => 'MA', 'postal_code' => '02108', 'country' => 'US']])->assertOk()->json('data');
        $session = $this->postJson('/api/v1/checkout/sessions', ['quote_id' => $quote['quote_id']], ['Idempotency-Key' => 'fulfillment-key-000001'])->assertOk()->json('data');
        $this->postJson('/api/v1/checkout/sessions/'.$session['id'].'/payment')->assertOk();

        return $session;
    }

    private function paid(array $session): int
    {
        $s = DB::table('checkout_sessions')->find($session['id']);
        $event = [...$this->gateway->sessions[$s->provider_reference], 'status' => 'succeeded', 'event_id' => 'evt_fulfill', 'type' => 'checkout.session.completed'];
        app(PaymentService::class)->apply($event);
        $id = DB::table('orders')->where('checkout_session_id', $s->id)->value('id');
        (new FulfillOrder($id))->handle(app(FulfillmentService::class));

        return $id;
    }

    private function podEvent(string $state, string $id): void
    {
        $pod = DB::table('pod_orders')->first();
        $raw = json_encode(['id' => $id, 'external_id' => $pod->external_id, 'state' => $state]);
        $t = time();
        $signature = 't='.$t.',v1='.hash_hmac('sha256', $t.'.'.$raw, config('fulfillment.mock_webhook_secret'));
        $this->call('POST', '/api/v1/webhooks/pod/mock', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_X_POD_SIGNATURE' => $signature], $raw)->assertOk();
        $event = DB::table('pod_events')->where('event_id', 'mock:'.$id)->first();
        (new ProcessPodEvent($event->id))->handle(app(PodService::class));
    }

    public function test_verified_mixed_order_routes_once_and_binds_purchase_file_versions(): void
    {
        $s = $this->checkout(['pdf', 'epub', 'audiobook', 'paperback']);
        $this->assertDatabaseCount('digital_entitlements', 0);
        $id = $this->paid($s);
        $this->paid($s);
        $this->assertDatabaseCount('digital_entitlements', 3);
        $this->getJson('/api/v1/library?page=1&q=')->assertOk()->assertJsonCount(3, 'data.data');
        $this->assertDatabaseCount('pod_orders', 1);
        $this->assertDatabaseCount('pod_quotes', 1);
        $this->assertDatabaseCount('ledger_transactions', 0);
        Queue::assertPushed(FulfillOrder::class);
        $e = DB::table('digital_entitlements')->first();
        $this->file($e->edition_id, 'master', 2);
        $link = $this->postJson('/api/v1/library/'.$e->id.'/download')->assertOk();
        $this->assertSame($e->file_version_id, DB::table('download_events')->first()->file_version_id);
        $this->assertStringNotContainsString('storage_key', json_encode($this->getJson('/api/v1/library')->assertOk()->json()));
        $this->get($link->json('data.url'))->assertOk();
        $this->getJson($link->json('data.url'))->assertForbidden();
        $this->getJson('/api/v1/orders/'.$id.'/fulfillment')->assertOk()->assertJsonCount(4, 'data.items');
    }

    public function test_owner_expiry_revocation_and_quarantine_are_rechecked_at_redemption(): void
    {
        $this->paid($this->checkout(['pdf']));
        $e = DB::table('digital_entitlements')->first();
        $url = $this->postJson('/api/v1/library/'.$e->id.'/download')->assertOk()->json('data.url');
        $other = User::factory()->create();
        Sanctum::actingAs($other);
        $this->getJson('/api/v1/library/'.$e->id)->assertNotFound();
        $this->postJson('/api/v1/library/'.$e->id.'/download')->assertNotFound();
        $this->getJson($url)->assertNotFound();
        Sanctum::actingAs($this->buyer);
        $this->travel(3)->minutes();
        $this->getJson($url)->assertForbidden();
        $this->travelBack();
        $url = $this->postJson('/api/v1/library/'.$e->id.'/download')->assertOk()->json('data.url');
        $v = DB::table('edition_file_versions')->find($e->file_version_id);
        DB::table('edition_files')->where('id', $v->edition_file_id)->update(['scanning_status' => 'infected']);
        $this->getJson($url)->assertForbidden();
        DB::table('digital_entitlements')->where('id', $e->id)->update(['status' => 'revoked']);
        $this->postJson('/api/v1/library/'.$e->id.'/download')->assertNotFound();
    }

    public function test_mock_timeout_recovery_does_not_send_second_print_and_status_never_regresses(): void
    {
        $id = $this->paid($this->checkout());
        $p = DB::table('pod_orders')->first();
        config(['fulfillment.mock_failure' => 'timeout_after_accept']);
        try {
            app(PodService::class)->submit($p->id);
            $this->fail('Expected ambiguous timeout');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString('timeout', $e->getMessage());
        }
        $this->assertDatabaseCount('mock_pod_requests', 1);
        config(['fulfillment.mock_failure' => null]);
        app(PodService::class)->submit($p->id);
        app(PodService::class)->submit($p->id);
        $this->assertDatabaseCount('mock_pod_requests', 1);
        $this->podEvent('in_production', 'production1');
        $this->podEvent('shipped', 'shipping1');
        $this->podEvent('shipped', 'shipping1');
        $this->podEvent('delivered', 'delivery1');
        $this->podEvent('in_production', 'oldproduction');
        $this->assertDatabaseHas('pod_orders', ['id' => $p->id, 'status' => 'delivered']);
        $this->assertDatabaseCount('shipments', 1);
        $this->assertDatabaseCount('shipment_events', 2);
        $this->getJson('/api/v1/orders/'.$id.'/shipments')->assertOk()->assertJsonPath('data.0.status', 'delivered');
        $this->assertDatabaseCount('ledger_transactions', 0);
    }

    public function test_refund_revokes_preissued_download_and_holds_print_for_cancel_review(): void
    {
        $order = $this->paid($this->checkout());
        $e = DB::table('digital_entitlements')->first();
        $url = $this->postJson('/api/v1/library/'.$e->id.'/download')->assertOk()->json('data.url');
        $p = DB::table('payments')->where('order_id', $order)->first();
        $items = DB::table('order_items')->where('order_id', $order)->get();
        $refund = DB::table('refunds')->insertGetId(['order_id' => $order, 'payment_id' => $p->id, 'reason' => 'Confirmed acceptance refund', 'amount' => $p->amount, 'currency' => $p->currency, 'status' => 'submitted', 'provider_reference' => 're_phase6', 'idempotency_key' => 'phase6-refund']);
        foreach ($items as $i) {
            DB::table('refund_items')->insert(['refund_id' => $refund, 'order_item_id' => $i->id, 'amount' => $i->item_total]);
        }
        app(RefundService::class)->confirm(['reference' => 're_phase6', 'refund_status' => 'succeeded', 'amount_minor' => Money::minor((string) $p->amount), 'currency' => $p->currency, 'intent_id' => $p->provider_intent_id]);
        $this->getJson($url)->assertNotFound();
        $this->assertDatabaseHas('digital_entitlements', ['status' => 'revoked', 'revocation_reason' => 'confirmed_refund']);
        $this->assertDatabaseHas('pod_orders', ['cancellation_requested' => true]);
        $this->assertDatabaseHas('fulfillment_exceptions', ['category' => 'refund_cancel_review']);
    }

    public function test_rights_takedown_blocks_grants_and_existing_downloads(): void
    {
        $s = $this->checkout(['pdf']);
        $id = $this->paid($s);
        $e = DB::table('digital_entitlements')->first();
        $url = $this->postJson('/api/v1/library/'.$e->id.'/download')->assertOk()->json('data.url');
        DB::table('rights_grants')->update(['status' => 'revoked']);
        $this->getJson($url)->assertForbidden();
        $this->postJson('/api/v1/library/'.$e->id.'/download')->assertForbidden();
        $this->getJson('/api/v1/library/'.$e->id)->assertOk()->assertJsonPath('data.download_allowed', false);
    }

    public function test_pod_cutoff_and_seller_privacy_and_admin_mfa_permissions(): void
    {
        $id = $this->paid($this->checkout());
        $pod = DB::table('pod_orders')->first();
        app(PodService::class)->submit($pod->id);
        $this->podEvent('in_production', 'production1');
        try {
            app(PodService::class)->cancel($pod->id, 'Customer requested cancellation');
            $this->fail('Cutoff must block');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(409, $e->getStatusCode());
        }
        Sanctum::actingAs($this->owners['pdf']);
        $view = $this->getJson('/api/v1/seller/orders/'.$id.'/fulfillment')->assertOk()->assertJsonCount(1, 'data.items');
        $this->assertStringNotContainsString('address', json_encode($view->json()));
        $this->getJson('/api/v1/admin/pod-orders/'.$pod->id)->assertForbidden();
        Sanctum::actingAs($this->owners['epub']);
        $this->getJson('/api/v1/seller/orders/'.$id.'/fulfillment')->assertNotFound();
        $admin = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $admin->assignRole('super_admin');
        Sanctum::actingAs($admin, ['customer']);
        $this->getJson('/api/v1/admin/pod-orders')->assertForbidden();
        Sanctum::actingAs($admin, ['mfa']);
        $this->getJson('/api/v1/admin/pod-orders/'.$pod->id)->assertOk()->assertJsonMissingPath('data.submission_snapshot');
    }

    public function test_unsupported_specs_and_missing_real_provider_surface_explicit_blocks(): void
    {
        $sku = DB::table('skus')->find($this->skus['paperback']);
        DB::table('editions')->where('id', $sku->edition_id)->update(['specifications' => json_encode(['binding' => 'spiral'])]);
        $p = app(PodService::class)->validate($sku->id);
        $this->assertSame('invalid', $p->validation_status);
        $this->assertStringContainsString('unsupported_trim', $p->validation_errors);
        config(['fulfillment.pod_mode' => 'blocked', 'fulfillment.mock_enabled' => false]);
        $id = $this->paid($this->checkout(['paperback']));
        $this->assertDatabaseHas('pod_orders', ['status' => 'blocked']);
        $this->assertDatabaseHas('fulfillment_exceptions', ['category' => 'provider_blocked']);
        $this->assertDatabaseCount('mock_pod_requests', 0);
        $this->postJson('/api/v1/webhooks/pod/lulu', [])->assertStatus(503);
    }

    public function test_unpaid_and_expired_provider_quotes_cannot_submit_and_cancellation_is_idempotent(): void
    {
        $s = $this->checkout();
        $order = DB::table('orders')->where('checkout_session_id', $s['id'])->value('id');
        app(FulfillmentService::class)->fulfill($order);
        $this->assertDatabaseCount('digital_entitlements', 0);
        $this->assertDatabaseCount('mock_pod_requests', 0);
        $this->paid($s);
        $pod = DB::table('pod_orders')->first();
        $this->travel(16)->minutes();
        try {
            app(PodService::class)->submit($pod->id);
            $this->fail('Expired quote must require cost review.');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(409, $e->getStatusCode());
        }
        $this->travelBack();
        app(PodService::class)->submit($pod->id);
        app(PodService::class)->cancel($pod->id, 'Buyer cancellation before production');
        app(PodService::class)->cancel($pod->id, 'Duplicate cancellation before production');
        $this->assertDatabaseHas('pod_orders', ['id' => $pod->id, 'status' => 'cancelled']);
        $this->assertDatabaseCount('mock_pod_requests', 1);
    }

    public function test_exception_actions_require_reason_current_version_and_do_not_override_provider_block(): void
    {
        config(['fulfillment.pod_mode' => 'blocked', 'fulfillment.mock_enabled' => false]);
        $this->paid($this->checkout(['paperback']));
        $exception = DB::table('fulfillment_exceptions')->where('category', 'provider_blocked')->first();
        $admin = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $admin->assignRole('super_admin');
        Sanctum::actingAs($admin, ['mfa']);
        $base = '/api/v1/admin/fulfillment/exceptions/'.$exception->id;
        $this->postJson($base.'/resolve', ['version' => 1])->assertUnprocessable();
        $this->postJson($base.'/retry', ['version' => 1, 'reason' => 'Attempt safe recovery'])->assertConflict();
        $this->postJson($base.'/resolve', ['version' => 1, 'reason' => 'Awaiting approved provider contract'])->assertOk();
        $this->postJson($base.'/resolve', ['version' => 1, 'reason' => 'Stale resolution request'])->assertConflict();
        $this->assertDatabaseHas('pod_orders', ['status' => 'blocked']);
        $this->assertDatabaseCount('mock_pod_requests', 0);
    }

    public function test_dispute_revokes_access_without_creating_new_financial_settlement(): void
    {
        $order = $this->paid($this->checkout());
        $p = DB::table('payments')->where('order_id', $order)->first();
        $event = ['status' => 'dispute', 'intent_id' => $p->provider_intent_id, 'event_id' => 'evt_phase6_dispute'];
        app(PaymentService::class)->apply($event);
        app(PaymentService::class)->apply($event);
        $this->assertDatabaseHas('digital_entitlements', ['status' => 'revoked', 'revocation_reason' => 'payment_dispute_hold']);
        $this->assertDatabaseHas('pod_orders', ['cancellation_requested' => true]);
        $this->assertSame(1, DB::table('financial_events')->where('event_type', 'payment.dispute_received')->count());
        $this->assertDatabaseCount('ledger_transactions', 0);
    }

    public function test_postgresql_prevents_rewriting_purchase_file_identity(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL immutable identity trigger.');
        }
        $this->paid($this->checkout(['pdf']));
        $this->expectException(QueryException::class);
        DB::table('edition_file_versions')->update(['storage_key' => 'unapproved/replacement']);
    }

    public function test_address_rejection_and_unsupported_territory_are_actionable_and_mock_cannot_run_in_production(): void
    {
        $this->paid($this->checkout(['paperback']));
        config(['fulfillment.mock_failure' => 'address_rejected']);
        $pod = DB::table('pod_orders')->first();
        app(PodService::class)->submit($pod->id);
        $this->assertDatabaseHas('pod_orders', ['id' => $pod->id, 'status' => 'rejected']);
        $this->assertDatabaseHas('fulfillment_exceptions', ['pod_order_id' => $pod->id, 'category' => 'provider_rejected']);
        $adapter = app(PodAdapter::class);
        try {
            $adapter->quote([], 1, ['country' => 'MX', 'postal_code' => '12345'], 'USD');
            $this->fail('Out-of-territory provider quote accepted.');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(422, $e->getStatusCode());
        }
        app()->instance('env', 'production');
        try {
            $adapter->getOrder(null, $pod->idempotency_key);
            $this->fail('Mock adapter must never run as a live integration.');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(503, $e->getStatusCode());
        }
    }

    public function test_valid_audio_package_and_fake_chapter_content_are_checked(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'audio');
        try {
            $zip = new \ZipArchive;
            $zip->open($file, \ZipArchive::OVERWRITE);
            $zip->addFromString('chapter-1.mp3', 'ID3 synthetic chapter');
            $zip->addFromString('metadata.json', '{"title":"Test audiobook"}');
            $zip->close();
            app(AudioPackageValidator::class)->validate($file);
            $this->assertTrue(true);
            $zip->open($file, \ZipArchive::OVERWRITE);
            $zip->addFromString('chapter-1.mp3', '<?php unsafe fake audio');
            $zip->close();
            $this->expectException(HttpExceptionInterface::class);
            app(AudioPackageValidator::class)->validate($file);
        } finally {
            unlink($file);
        }
    }

    public function test_forged_webhook_and_unsafe_audio_packages_are_rejected(): void
    {
        $this->postJson('/api/v1/webhooks/pod/mock', ['id' => 'forged'])->assertBadRequest();
        $file = tempnam(sys_get_temp_dir(), 'audio');
        $z = new \ZipArchive;
        $z->open($file, \ZipArchive::OVERWRITE);
        $z->addFromString('../outside.mp3', 'ID3 unsafe');
        $z->close();
        try {
            app(AudioPackageValidator::class)->validate($file);
            $this->fail('Unsafe ZIP accepted');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(422, $e->getStatusCode());
        } finally {
            unlink($file);
        }
    }
}
