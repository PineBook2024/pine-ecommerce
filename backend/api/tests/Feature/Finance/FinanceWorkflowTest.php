<?php

namespace Tests\Feature\Finance;

use App\Models\User;
use App\Modules\Commissions\Services\CommissionService;
use App\Modules\Disputes\Services\DisputeService;
use App\Modules\FinancialLedger\Jobs\ReconcileFinance;
use App\Modules\Ledger\Services\FinancePostingService;
use App\Modules\Ledger\Services\LedgerService;
use App\Modules\Orders\Jobs\FulfillOrder;
use App\Modules\Orders\Services\FulfillmentService;
use App\Modules\Payments\Adapters\FakePaymentGateway;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payments\Jobs\ProcessPaymentEvent;
use App\Modules\Payments\Services\PaymentService;
use App\Modules\Payouts\Services\PayoutService;
use App\Modules\PrintOnDemand\Jobs\ProcessPodEvent;
use App\Modules\PrintOnDemand\Services\PodService;
use App\Modules\Reconciliation\Services\ReconciliationService;
use App\Modules\Refunds\Services\RefundService;
use App\Modules\SellerBalances\Services\BalanceService;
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

class FinanceWorkflowTest extends TestCase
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
        config(['finance.enabled' => true, 'finance.payout_mode' => 'mock', 'finance.kill_switch' => false, 'finance.mock_secret' => 'phase7-test-signing-secret-at-least-24']);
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
        }
        $this->financialRules();
        Sanctum::actingAs($this->buyer, ['customer']);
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

        app(FinancePostingService::class)->process(DB::table('financial_events')->where('order_id', $id)->where('event_type', 'payment.captured')->value('id'));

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

    private User $maker;

    private User $approver;

    private function financialRules(array $overrides = []): void
    {
        $this->maker = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $this->maker->assignRole('finance_admin');
        $this->approver = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $this->approver->assignRole('finance_admin');
        Sanctum::actingAs($this->maker, ['mfa']);
        $policy = $this->postJson('/api/v1/admin/finance/policies', [...['digital_hold_days' => 0, 'physical_hold_days' => 0, 'reserve_bps' => 1000, 'reserve_days' => 7, 'minimum_minor' => 100, 'daily_limit_minor' => 100000000, 'daily_count_limit' => 10, 'fee_payer' => 'platform', 'pod_payer' => 'platform'], ...$overrides])->assertOk()->json('data');
        $rule = $this->postJson('/api/v1/admin/commissions', ['commission_type' => 'percent', 'rate_or_amount' => '2000', 'start_at' => now()->subDay()->toIso8601String()])->assertOk()->json('data');
        Sanctum::actingAs($this->approver, ['mfa']);
        $this->postJson('/api/v1/admin/finance/policies/'.$policy['id'].'/approve')->assertOk();
        $this->postJson('/api/v1/admin/commissions/'.$rule['id'].'/approve')->assertOk();
    }

    private function sellerId(string $format = 'pdf'): int
    {
        return DB::table('sellers')->where('owner_user_id', $this->owners[$format]->id)->value('id');
    }

    private function balance(string $bucket = 'available', string $format = 'pdf', string $currency = 'USD'): int
    {
        return app(BalanceService::class)->amount($this->sellerId($format), $currency, $bucket);
    }

    private function financeEvent(array $event): void
    {
        $raw = json_encode($event);
        $t = time();
        $sig = 't='.$t.',v1='.hash_hmac('sha256', $t.'.'.$raw, config('finance.mock_secret'));
        $this->call('POST', '/api/v1/webhooks/payments/mock_payout', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_X_PAYOUT_SIGNATURE' => $sig], $raw)->assertOk();
        $id = DB::table('payment_events')->where('provider', 'mock_payout')->where('event_id', $event['event_id'])->value('id');
        (new ProcessPaymentEvent($id))->handle(app(PaymentService::class));
    }

    private function verifiedAccount(): string
    {
        Sanctum::actingAs($this->owners['pdf'], ['customer']);
        $account = $this->postJson('/api/v1/seller/payout-account/onboarding', ['currency' => 'USD'])->assertOk()->json('data.account_id');
        $this->financeEvent(['event_id' => 'account-verified', 'type' => 'account.updated', 'reference' => $account, 'account' => $account, 'currency' => 'USD', 'country' => 'US', 'verified' => true]);
        Sanctum::actingAs($this->buyer, ['customer']);

        return $account;
    }

    private function batch(): object
    {
        Sanctum::actingAs($this->maker, ['mfa']);
        $batch = $this->postJson('/api/v1/admin/payout-batches', ['currency' => 'USD', 'seller_ids' => [$this->sellerId()]], ['Idempotency-Key' => 'payout-batch-test-00001'])->assertOk()->json('data');
        $this->postJson('/api/v1/admin/payout-batches/'.$batch['id'].'/approve')->assertForbidden();
        Sanctum::actingAs($this->approver, ['mfa']);
        $this->postJson('/api/v1/admin/payout-batches/'.$batch['id'].'/approve')->assertOk();
        $this->postJson('/api/v1/admin/payout-batches/'.$batch['id'].'/execute')->assertOk();

        return DB::table('payouts')->where('batch_id', $batch['id'])->first();
    }

    private function settlement(object $p, string $account): object
    {
        $s = app(PayoutService::class);
        $s->execute($p->id);
        $p = DB::table('payouts')->find($p->id);
        $this->financeEvent(['event_id' => 'transfer-paid', 'type' => 'transfer.paid', 'reference' => $p->provider_transfer_id, 'amount_minor' => Money::minor((string) $p->amount), 'currency' => 'USD', 'account' => $account]);
        $s->execute($p->id);
        $p = DB::table('payouts')->find($p->id);
        $this->financeEvent(['event_id' => 'bank-paid', 'type' => 'payout.paid', 'reference' => $p->provider_payout_id, 'amount_minor' => Money::minor((string) $p->amount), 'currency' => 'USD', 'account' => $account]);

        return DB::table('payouts')->find($p->id);
    }

    public function test_sale_is_balanced_versioned_and_currency_segregated_and_duplicate_capture_has_one_effect(): void
    {
        $session = $this->checkout();
        $order = $this->paid($session);
        $this->paid($session);
        $this->assertDatabaseCount('commission_calculations', 2);
        $this->assertSame(800, $this->balance('pending'));
        $this->assertSame(0, $this->balance('available'));
        $this->assertSame(0, $this->balance('available', 'pdf', 'CAD'));
        foreach (DB::table('ledger_transactions')->whereNotNull('event_key')->get() as $t) {
            $e = DB::table('ledger_entries')->where('transaction_id', $t->id)->get();
            $this->assertSame(0, $e->sum(fn ($l) => Money::minor((string) $l->debit) - Money::minor((string) $l->credit)));
            $this->assertTrue((bool) $t->sealed);
        }
        $this->getJson('/api/v1/orders/'.$order)->assertOk()->assertJsonMissingPath('data.items.0.finance');
        $this->getJson('/api/v1/checkout/quotes/'.$session['quote_id'])->assertOk()->assertJsonMissingPath('data.items.0.finance');
    }

    public function test_fulfillment_risk_reserves_release_and_projection_is_rebuildable(): void
    {
        $order = $this->paid($this->checkout());
        $b = app(BalanceService::class);
        $b->releaseEligible();
        $this->assertSame(720, $this->balance());
        $this->assertSame(80, $this->balance('reserved'));
        $this->assertSame(800, $this->balance('pending', 'paperback'));
        DB::table('seller_balance_projections')->where('seller_id', $this->sellerId())->update(['available_amount' => '9999.00']);
        $summary = $b->rebuild($this->sellerId(), 'USD');
        $this->assertSame('7.20', $summary['available_amount']);
        $b->releaseEligible();
        $this->assertSame(720, $this->balance());
        $this->travel(8)->days();
        $b->releaseEligible();
        $this->assertSame(800, $this->balance());
        $this->assertSame(0, $this->balance('reserved'));
    }

    public function test_provider_timeout_idempotency_transfer_is_not_bank_payout_and_verified_settlement(): void
    {
        $this->paid($this->checkout(['pdf']));
        app(BalanceService::class)->releaseEligible();
        $account = $this->verifiedAccount();
        $p = $this->batch();
        config(['finance.mock_timeout' => 'transfer']);
        try {
            app(PayoutService::class)->execute($p->id);
            $this->fail('Timeout expected.');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString('timeout', $e->getMessage());
        }
        $this->assertSame(0, $this->balance());
        $this->assertSame(720, $this->balance('in_transit'));
        $this->assertSame(1, DB::table('mock_finance_records')->where('external_id', 'like', 'tr_mock_%')->count());
        config(['finance.mock_timeout' => null]);
        app(PayoutService::class)->execute($p->id);
        $this->assertDatabaseHas('payouts', ['id' => $p->id, 'status' => 'transferring']);
        $p = $this->settlement($p, $account);
        $this->assertSame('settled', $p->status);
        $this->settlement($p, $account);
        $this->assertSame(0, $this->balance('in_transit'));
        $this->assertSame(1, DB::table('ledger_transactions')->where('event_key', 'payout-settled:'.$p->id)->count());
        $this->assertSame(1, DB::table('mock_finance_records')->where('external_id', 'like', 'po_mock_%')->count());
    }

    public function test_missing_account_currency_kill_switch_and_negative_balance_block_execution(): void
    {
        $this->paid($this->checkout(['pdf']));
        app(BalanceService::class)->releaseEligible();
        $e = app(PayoutService::class)->eligibility($this->sellerId(), 'USD');
        $this->assertContains('verified_connected_account_required', $e['reasons']);
        $this->verifiedAccount();
        config(['finance.kill_switch' => true]);
        $e = app(PayoutService::class)->eligibility($this->sellerId(), 'USD');
        $this->assertContains('kill_switch_enabled', $e['reasons']);
        Sanctum::actingAs($this->owners['pdf']);
        $this->postJson('/api/v1/seller/payout-account/onboarding', ['currency' => 'CAD'])->assertUnprocessable();
        $this->postJson('/api/v1/admin/payout-batches', [])->assertForbidden();
    }

    public function test_return_after_settlement_releases_once_and_disables_account(): void
    {
        $this->paid($this->checkout(['pdf']));
        app(BalanceService::class)->releaseEligible();
        $account = $this->verifiedAccount();
        $p = $this->settlement($this->batch(), $account);
        $event = ['event_id' => 'bank-returned', 'type' => 'payout.returned', 'reference' => $p->provider_payout_id, 'amount_minor' => 720, 'currency' => 'USD', 'account' => $account];
        $this->financeEvent($event);
        $this->financeEvent($event);
        $this->assertSame(720, $this->balance());
        $this->assertDatabaseHas('payouts', ['id' => $p->id, 'status' => 'returned']);
        $this->assertDatabaseHas('seller_payment_accounts', ['verification_status' => 'pending']);
        $this->assertSame(1, DB::table('ledger_transactions')->where('event_key', 'payout-return:'.$p->id)->count());
    }

    public function test_seller_statements_and_finance_are_tenant_scoped_and_staff_require_mfa(): void
    {
        $this->paid($this->checkout(['pdf']));
        Sanctum::actingAs($this->owners['pdf']);
        $this->getJson('/api/v1/seller/earnings/summary?currency=USD')->assertOk()->assertJsonPath('data.currencies.0.commission', '2.00');
        $s = $this->postJson('/api/v1/seller/statements/generate', ['currency' => 'USD', 'from' => today()->startOfMonth()->toDateString(), 'to' => today()->toDateString()])->assertOk()->json('data');
        $this->get('/api/v1/seller/statements/'.$s['id'].'/download')->assertOk();
        $this->getJson('/api/v1/seller/statements')->assertOk()->assertJsonMissingPath('data.data.0.storage_key');
        Sanctum::actingAs($this->owners['epub']);
        $this->getJson('/api/v1/seller/statements/'.$s['id'].'/download')->assertNotFound();
        Sanctum::actingAs($this->approver, ['customer']);
        $this->getJson('/api/v1/admin/finance/overview')->assertForbidden();
    }

    public function test_partial_refund_after_payout_creates_debt_and_preserves_fulfillment_policy(): void
    {
        $order = $this->paid($this->checkout(['pdf']));
        app(BalanceService::class)->releaseEligible();
        $account = $this->verifiedAccount();
        $this->settlement($this->batch(), $account);
        $payment = DB::table('payments')->where('order_id', $order)->first();
        $item = DB::table('order_items')->where('order_id', $order)->first();
        $refund = DB::table('refunds')->insertGetId(['order_id' => $order, 'payment_id' => $payment->id, 'reason' => 'Refund acceptance', 'amount' => '5.00', 'currency' => 'USD', 'status' => 'submitted', 'provider_reference' => 're_finance', 'idempotency_key' => 'refund-finance-test']);
        DB::table('refund_items')->insert(['refund_id' => $refund, 'order_item_id' => $item->id, 'amount' => '5.00']);
        app(RefundService::class)->confirm(['reference' => 're_finance', 'refund_status' => 'succeeded', 'amount_minor' => 500, 'currency' => 'USD', 'intent_id' => $payment->provider_intent_id]);
        $event = DB::table('financial_events')->where('event_type', 'payment.refunded')->first();
        app(FinancePostingService::class)->process($event->id);
        app(FinancePostingService::class)->process($event->id);
        $this->assertSame(320, $this->balance('debt'));
        $this->assertDatabaseHas('digital_entitlements', ['status' => 'revoked']);
        $this->assertDatabaseCount('refund_finance_allocations', 1);
    }

    public function test_dispute_loss_and_refund_do_not_double_deduct_seller_proceeds(): void
    {
        $order = $this->paid($this->checkout(['pdf']));
        $p = DB::table('payments')->where('order_id', $order)->first();
        $service = app(DisputeService::class);
        $event = ['reference' => 'dp_test', 'intent_id' => $p->provider_intent_id, 'amount_minor' => 1000, 'currency' => 'USD', 'outcome' => null];
        $service->receive($event);
        $this->assertSame(800, $this->balance('held'));
        $service->receive([...$event, 'outcome' => 'lost']);
        $service->receive([...$event, 'outcome' => 'lost']);
        $this->assertSame(0, $this->balance('pending'));
        $this->assertSame(0, $this->balance('held'));
        $this->assertSame(0, $this->balance('debt'));
        $this->assertSame(1, DB::table('ledger_transactions')->where('source_type', 'dispute_loss')->count());
        $item = DB::table('order_items')->where('order_id', $order)->first();
        $refund = DB::table('refunds')->insertGetId(['order_id' => $order, 'payment_id' => $p->id, 'reason' => 'Overlapping confirmed refund', 'amount' => '5.00', 'currency' => 'USD', 'status' => 'submitted', 'provider_reference' => 're_overlap', 'idempotency_key' => 'refund-dispute-overlap']);
        DB::table('refund_items')->insert(['refund_id' => $refund, 'order_item_id' => $item->id, 'amount' => '5.00']);
        app(RefundService::class)->confirm(['reference' => 're_overlap', 'refund_status' => 'succeeded', 'amount_minor' => 500, 'currency' => 'USD', 'intent_id' => $p->provider_intent_id]);
        app(FinancePostingService::class)->process(DB::table('financial_events')->where('event_type', 'payment.refunded')->value('id'));
        $this->assertSame(0, $this->balance('debt'));
        $this->assertDatabaseHas('refund_finance_allocations', ['seller_amount' => '0.00', 'dispute_offset' => '5.00']);
        $this->assertDatabaseHas('finance_exceptions', ['category' => 'refund_dispute_overlap']);
    }

    public function test_signed_reconciliation_matches_exact_ids_and_records_unmatched_variance(): void
    {
        $order = $this->paid($this->checkout(['pdf']));
        $p = DB::table('payments')->where('order_id', $order)->first();
        Sanctum::actingAs($this->maker, ['mfa']);
        $input = ['source_statement_ref' => 'statement-test-one', 'currency' => 'USD', 'period_start' => today()->toDateString(), 'period_end' => today()->toDateString(), 'records' => [['external_reference' => $p->payment_external_id, 'kind' => 'capture', 'amount' => '10.00', 'currency' => 'USD'], ['external_reference' => 'missing-external-id', 'kind' => 'payout', 'amount' => '1.00', 'currency' => 'USD']]];
        $signature = hash_hmac('sha256', 'statement.'.ReconciliationService::canonical($input), config('finance.mock_secret'));
        $this->postJson('/api/v1/admin/reconciliations', $input)->assertForbidden();
        $r = $this->postJson('/api/v1/admin/reconciliations', $input, ['X-Statement-Signature' => $signature])->assertOk()->json('data');
        $this->assertSame(1, $r['matched_count']);
        $this->assertDatabaseHas('reconciliation_items', ['match_status' => 'missing_internal']);
        $this->postJson('/api/v1/admin/reconciliations', $input, ['X-Statement-Signature' => $signature])->assertOk();
        $this->assertDatabaseCount('reconciliation_runs', 1);
    }

    public function test_adjustments_require_separate_approval_and_journal_is_immutable(): void
    {
        $this->paid($this->checkout(['pdf']));
        Sanctum::actingAs($this->maker, ['mfa']);
        $a = $this->postJson('/api/v1/admin/adjustments', ['seller_id' => $this->sellerId(), 'currency' => 'USD', 'amount' => '1.00', 'reason_code' => 'seller_credit', 'reason' => 'Approved sandbox correction'], ['Idempotency-Key' => 'adjustment-key-000001'])->assertOk()->json('data');
        $this->postJson('/api/v1/admin/adjustments/'.$a['id'].'/approve')->assertForbidden();
        Sanctum::actingAs($this->approver, ['mfa']);
        $this->postJson('/api/v1/admin/adjustments/'.$a['id'].'/approve')->assertOk();
        $this->assertSame(900, $this->balance('pending'));
        if (DB::getDriverName() === 'pgsql') {
            $this->expectException(QueryException::class);
            DB::table('ledger_entries')->update(['debit' => '99.00']);
        }
    }

    public function test_postgresql_financial_mutex_excludes_another_worker(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL concurrency lock test.');
        }$config = config('database.connections.pgsql');
        config(['database.connections.finance_competitor' => $config]);
        try {
            $result = DB::connection('finance_competitor')->selectOne('SELECT pg_try_advisory_xact_lock(700070) AS acquired');
            $this->assertFalse($result->acquired);
        } finally {
            DB::disconnect('finance_competitor');
        }
    }

    public function test_bank_failure_waits_for_verified_return_and_late_paid_does_not_spend_released_funds(): void
    {
        $this->paid($this->checkout(['pdf']));
        app(BalanceService::class)->releaseEligible();
        $account = $this->verifiedAccount();
        $p = $this->batch();
        $service = app(PayoutService::class);
        $service->execute($p->id);
        $p = DB::table('payouts')->find($p->id);
        $this->financeEvent(['event_id' => 'transfer-ok', 'type' => 'transfer.paid', 'reference' => $p->provider_transfer_id, 'amount_minor' => 720, 'currency' => 'USD', 'account' => $account]);
        $service->execute($p->id);
        $p = DB::table('payouts')->find($p->id);
        $base = ['reference' => $p->provider_payout_id, 'amount_minor' => 720, 'currency' => 'USD', 'account' => $account];
        $this->financeEvent([...$base, 'event_id' => 'bank-failed', 'type' => 'payout.failed']);
        $this->assertSame(720, $this->balance('in_transit'));
        $this->assertSame(0, $this->balance());
        $this->financeEvent([...$base, 'event_id' => 'bank-return', 'type' => 'payout.returned']);
        $this->assertSame(0, $this->balance('in_transit'));
        $this->assertSame(720, $this->balance());
        $this->financeEvent([...$base, 'event_id' => 'late-bank-paid', 'type' => 'payout.paid']);
        $this->assertSame(720, $this->balance());
        $this->assertDatabaseHas('payouts', ['id' => $p->id, 'status' => 'returned']);
    }

    public function test_changed_debt_after_transfer_blocks_new_bank_request(): void
    {
        $order = $this->paid($this->checkout(['pdf']));
        app(BalanceService::class)->releaseEligible();
        $account = $this->verifiedAccount();
        $p = $this->batch();
        $service = app(PayoutService::class);
        $service->execute($p->id);
        $p = DB::table('payouts')->find($p->id);
        $this->financeEvent(['event_id' => 'risk-transfer-paid', 'type' => 'transfer.paid', 'reference' => $p->provider_transfer_id, 'amount_minor' => 720, 'currency' => 'USD', 'account' => $account]);
        $j = app(LedgerService::class);
        $j->journal('test-debt', 'USD', [$j->line('seller_debt', 100, 0, $this->sellerId()), $j->line('cash', 0, 100)], 'test', 'debt');
        try {
            $service->execute($p->id);
            $this->fail('Debt must block new bank payout.');
        } catch (HttpExceptionInterface $e) {
            $this->assertSame(409, $e->getStatusCode());
        }$this->assertSame(0, DB::table('mock_finance_records')->where('external_id', 'like', 'po_mock_%')->count());
        $this->assertSame(720, $this->balance('in_transit'));
    }

    public function test_hold_release_never_overdraws_held_proceeds_consumed_by_refund(): void
    {
        $order = $this->paid($this->checkout(['pdf']));
        $i = DB::table('order_items')->where('order_id', $order)->first();
        $b = app(BalanceService::class);
        $j = app(LedgerService::class);
        $j->journal('test-split', 'USD', [$j->line('seller_pending', 400, 0, $this->sellerId(), $i->id), $j->line('seller_available', 0, 400, $this->sellerId(), $i->id)], 'test', 'split');
        $hold = $b->hold($this->sellerId(), 'USD', 700, 'manual_risk', 'mixed-source-risk', $i->id);
        $j->journal('test-loss', 'USD', [...$b->deduct($this->sellerId(), 'USD', 500, $i->id), $j->line('cash', 0, 500)], 'test', 'loss');
        $b->releaseHold($hold, 'Verified remaining risk cleared');
        $this->assertSame(0, $this->balance('held'));
        $this->assertSame(300, $this->balance() + $this->balance('pending'));
    }

    public function test_actual_pod_invoice_records_variance_without_overwriting_quote_or_order(): void
    {
        $order = $this->paid($this->checkout());
        app(PodService::class)->submit(DB::table('pod_orders')->value('id'));
        $this->podEvent('accepted', 'invoice-pod-accepted');
        $pod = DB::table('pod_orders')->first();
        $i = DB::table('order_items')->find($pod->order_item_id);
        $before = $i->snapshot;
        $quote = DB::table('pod_quotes')->find($pod->pod_quote_id);
        $cost = Money::minor((string) $quote->print_cost) + 55;
        $posting = app(FinancePostingService::class);
        $id = $posting->cost($i->id, 'pod_print', $cost, $pod->external_id.':invoice:one', 'trusted-checksum');
        $this->assertSame($id, $posting->cost($i->id, 'pod_print', $cost, $pod->external_id.':invoice:one', 'trusted-checksum'));
        $this->assertDatabaseHas('finance_cost_facts', ['id' => $id, 'variance' => '0.55', 'payer' => 'platform']);
        $this->assertSame($before, DB::table('order_items')->find($i->id)->snapshot);
        $this->assertDatabaseHas('finance_exceptions', ['category' => 'pod_invoice_variance']);
    }

    public function test_signed_webhook_rejects_forgery_and_stale_timestamp(): void
    {
        $raw = json_encode(['event_id' => 'forged', 'type' => 'payout.paid']);
        foreach ([['t' => time(), 'signature' => 'wrong'], ['t' => time() - 301, 'signature' => null]] as $case) {
            $signature = $case['signature'] ?? hash_hmac('sha256', $case['t'].'.'.$raw, config('finance.mock_secret'));
            $this->call('POST', '/api/v1/webhooks/payments/mock_payout', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_X_PAYOUT_SIGNATURE' => 't='.$case['t'].',v1='.$signature], $raw)->assertForbidden();
        }$this->assertDatabaseCount('payout_events', 0);
    }

    public function test_commission_fixed_override_is_currency_scoped_and_approved_rules_are_immutable(): void
    {
        Sanctum::actingAs($this->maker, ['mfa']);
        $rule = $this->postJson('/api/v1/admin/commissions', ['seller_id' => $this->sellerId(), 'edition_format' => 'pdf', 'commission_type' => 'fixed', 'rate_or_amount' => '1.25', 'currency' => 'USD', 'minimum' => '1.00', 'maximum' => '2.00', 'start_at' => now()->subHour()->toIso8601String()])->assertOk()->json('data');
        Sanctum::actingAs($this->approver, ['mfa']);
        $this->postJson('/api/v1/admin/commissions/'.$rule['id'].'/approve')->assertOk();
        $svc = app(CommissionService::class);
        $line = ['seller_id' => $this->sellerId(), 'format' => 'pdf', 'unit_price' => '10.00', 'quantity' => 1, 'discounts' => '0.00'];
        $this->assertSame('1.25', $svc->snapshot($line, 'USD')['commission_amount']);
        $this->assertSame('2.00', $svc->snapshot($line, 'CAD')['commission_amount']);
        if (DB::getDriverName() === 'pgsql') {
            $this->expectException(QueryException::class);
            DB::table('commission_rule_versions')->where('id', $rule['id'])->update(['rate_or_amount' => '9.00']);
        }
    }

    public function test_authenticated_fee_changes_become_variances_instead_of_rewriting_facts(): void
    {
        $order = $this->paid($this->checkout(['pdf']));
        $payment = DB::table('payments')->where('order_id', $order)->first();
        $service = app(ReconciliationService::class);
        $base = ['currency' => 'USD', 'period_start' => today()->toDateString(), 'period_end' => today()->toDateString()];
        foreach (['0.30', '0.40'] as $index => $amount) {
            $input = [...$base, 'source_statement_ref' => 'fee-report-'.$index, 'records' => [['external_reference' => $payment->payment_external_id, 'kind' => 'payment_fee', 'currency' => 'USD', 'amount' => $amount]]];
            $signature = hash_hmac('sha256', 'statement.'.$service::canonical($input), config('finance.mock_secret'));
            $service->run($input, $this->maker->id, $signature);
        }$this->assertDatabaseCount('finance_cost_facts', 1);
        $this->assertDatabaseHas('finance_cost_facts', ['kind' => 'payment_fee', 'amount' => '0.30']);
        $this->assertDatabaseHas('reconciliation_items', ['match_status' => 'fee_mismatch', 'variance' => '0.10']);
    }

    public function test_seller_paid_actual_fees_block_release_until_known_then_reduce_proceeds(): void
    {
        Sanctum::actingAs($this->maker, ['mfa']);
        $policy = $this->postJson('/api/v1/admin/finance/policies', ['digital_hold_days' => 0, 'physical_hold_days' => 0, 'reserve_bps' => 1000, 'reserve_days' => 7, 'minimum_minor' => 100, 'daily_limit_minor' => 100000000, 'daily_count_limit' => 10, 'fee_payer' => 'seller', 'pod_payer' => 'seller'])->assertOk()->json('data');
        Sanctum::actingAs($this->approver, ['mfa']);
        $this->postJson('/api/v1/admin/finance/policies/'.$policy['id'].'/approve')->assertOk();
        Sanctum::actingAs($this->buyer, ['customer']);
        $order = $this->paid($this->checkout(['pdf']));
        $b = app(BalanceService::class);
        $b->releaseEligible();
        $this->assertSame(0, $this->balance());
        $item = DB::table('order_items')->where('order_id', $order)->value('id');
        app(FinancePostingService::class)->cost($item, 'payment_fee', 100, 'actual-fee-paid-by-seller', 'verified-statement-checksum');
        $b->releaseEligible();
        $this->assertSame(630, $this->balance());
        $this->assertSame(70, $this->balance('reserved'));
        $this->assertSame(0, $this->balance('pending'));
    }

    public function test_platform_exports_are_mfa_finance_only_and_contain_both_journal_sides(): void
    {
        $this->paid($this->checkout(['pdf']));
        $url = '/api/v1/admin/finance/export?currency=USD&from='.today()->toDateString().'&to='.today()->toDateString();
        Sanctum::actingAs($this->owners['pdf'], ['customer']);
        $this->get($url, ['Accept' => 'application/json'])->assertForbidden();
        Sanctum::actingAs($this->maker, ['mfa']);
        $response = $this->get($url)->assertOk();
        $csv = $response->streamedContent();
        $this->assertStringContainsString('seller_pending', $csv);
        $this->assertStringContainsString('cash', $csv);
        $this->assertStringNotContainsString('private_storage_key', $csv);
    }

    public function test_monthly_statements_are_private_and_notify_only_active_seller_members_once(): void
    {
        $this->paid($this->checkout(['pdf']));
        $job = new ReconcileFinance;
        $job->handle();
        $job->handle();
        $this->assertDatabaseCount('seller_statements', 1);
        $this->assertSame(1, DB::table('notifications')->where('type', 'finance.statement_ready')->count());
        $notification = DB::table('notifications')->where('type', 'finance.statement_ready')->first();
        $this->assertSame($this->owners['pdf']->id, (int) $notification->notifiable_id);
        $this->assertStringNotContainsString('storage_key', $notification->data);
        $statement = DB::table('seller_statements')->first();
        $this->assertSame(today()->subMonthNoOverflow()->startOfMonth()->toDateString(), $statement->period_start);
    }

    public function test_won_dispute_releases_original_partition_once_without_creating_earnings(): void
    {
        $order = $this->paid($this->checkout(['pdf']));
        $p = DB::table('payments')->where('order_id', $order)->first();
        $e = ['reference' => 'dp_won', 'intent_id' => $p->provider_intent_id, 'amount_minor' => 1000, 'currency' => 'USD', 'outcome' => null];
        $service = app(DisputeService::class);
        $service->receive($e);
        $service->receive([...$e, 'outcome' => 'won']);
        $service->receive([...$e, 'outcome' => 'won']);
        $this->assertSame(800, $this->balance('pending'));
        $this->assertSame(0, $this->balance('held'));
        $this->assertSame(0, $this->balance('debt'));
        $this->assertSame(1, DB::table('ledger_transactions')->where('source_type', 'dispute_release')->count());
    }

    public function test_journal_rejects_negative_sides_and_postgres_rejects_empty_currency_header(): void
    {
        $j = app(LedgerService::class);
        try {
            $j->journal('invalid-negative', 'USD', [$j->line('cash', 100, 0), $j->line('commission', 0, 100), $j->line('cash', -1, 0)], 'test', 'invalid');
            $this->fail('Negative side must never be discarded.');
        } catch (\InvalidArgumentException $e) {
            $this->assertStringContainsString('nonnegative', $e->getMessage());
        }$this->assertDatabaseMissing('ledger_transactions', ['event_key' => 'invalid-negative']);
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL deferred header enforcement.');
        }DB::table('ledger_transactions')->insert(['reference' => 'empty-currency-header', 'event_key' => 'invalid-empty', 'currency' => 'USD', 'event_at' => now(), 'sealed' => false]);
        $this->expectException(QueryException::class);
        DB::statement('SET CONSTRAINTS phase7_balanced_header IMMEDIATE');
    }
}
