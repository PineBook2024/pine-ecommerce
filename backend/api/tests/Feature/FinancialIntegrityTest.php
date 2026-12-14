<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Ledger\Services\LedgerService;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class FinancialIntegrityTest extends TestCase
{
    use RefreshDatabase;

    public function test_idempotency_rejects_changed_ledger_payload(): void
    {
        $ledger = app(LedgerService::class);
        $ledger->post('reference', 'USD', [['type' => 'cash', 'debit' => 100, 'credit' => 0], ['type' => 'commission', 'debit' => 0, 'credit' => 100]]);
        $this->expectException(\InvalidArgumentException::class);
        $ledger->post('reference', 'USD', [['type' => 'cash', 'debit' => 200, 'credit' => 0], ['type' => 'commission', 'debit' => 0, 'credit' => 200]]);
    }

    public function test_refund_can_record_seller_negative_balance_without_losing_history(): void
    {
        $user = User::factory()->create();
        $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $user->id, 'display_name' => 'Test', 'country' => 'US', 'status' => 'approved']);
        $ledger = app(LedgerService::class);
        $sale = $ledger->post('sale', 'CAD', [['type' => 'cash', 'debit' => 1000, 'credit' => 0], ['type' => 'seller_payable', 'seller_id' => $seller, 'debit' => 0, 'credit' => 1000]]);
        $ledger->post('historical-transfer', 'CAD', [['type' => 'seller_payable', 'seller_id' => $seller, 'debit' => 1000, 'credit' => 0], ['type' => 'cash', 'debit' => 0, 'credit' => 1000]]);
        $ledger->reverse($sale, 'refund');
        $this->assertSame(-1000, $ledger->balance($seller, 'CAD'));
        $this->assertDatabaseCount('ledger_transactions', 3);
    }

    public function test_postgres_prevents_mutating_posted_entries(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL trigger test.');
        }
        $ledger = app(LedgerService::class);
        $id = $ledger->post('immutable', 'USD', [['type' => 'cash', 'debit' => 100, 'credit' => 0], ['type' => 'commission', 'debit' => 0, 'credit' => 100]]);
        $this->expectException(QueryException::class);
        DB::table('ledger_entries')->where('transaction_id', $id)->update(['debit' => 1]);
    }

    public function test_postgres_prevents_appending_to_sealed_transaction(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL trigger test.');
        }
        $id = app(LedgerService::class)->post('sealed', 'USD', [['type' => 'cash', 'debit' => 100, 'credit' => 0], ['type' => 'commission', 'debit' => 0, 'credit' => 100]]);
        $entry = DB::table('ledger_entries')->where('transaction_id', $id)->first();
        $this->expectException(QueryException::class);
        DB::table('ledger_entries')->insert(['transaction_id' => $id, 'account_id' => $entry->account_id, 'debit' => '1.00', 'credit' => '0.00', 'currency' => 'USD']);
    }

    public function test_postgres_checks_balance_at_transaction_boundary(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL deferred constraint test.');
        }
        $account = DB::table('ledger_accounts')->insertGetId(['account_key' => 'cash:USD', 'type' => 'cash', 'currency' => 'USD']);
        $tx = DB::table('ledger_transactions')->insertGetId(['reference' => 'unbalanced-direct-sql', 'event_at' => now(), 'sealed' => false]);
        DB::table('ledger_entries')->insert(['transaction_id' => $tx, 'account_id' => $account, 'debit' => '1.00', 'credit' => '0.00', 'currency' => 'USD']);
        $this->expectException(QueryException::class);
        DB::statement('SET CONSTRAINTS ledger_balance IMMEDIATE');
    }
}
