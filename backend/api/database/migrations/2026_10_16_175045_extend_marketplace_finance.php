<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_policy_versions', function (Blueprint $t) {
            $t->id();
            $t->string('state')->default('draft');
            $t->json('rules');
            $t->foreignId('created_by')->constrained('users');
            $t->foreignId('approved_by')->nullable()->constrained('users');
            $t->timestampTz('approved_at')->nullable();
            $t->timestampsTz();
        });
        Schema::create('commission_rule_versions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->nullable()->constrained();
            $t->string('edition_format')->nullable();
            $t->string('commission_type');
            $t->string('basis');
            $t->decimal('rate_or_amount', 12, 2);
            $t->string('currency', 3)->nullable();
            $t->decimal('minimum', 12, 2)->nullable();
            $t->decimal('maximum', 12, 2)->nullable();
            $t->timestampTz('start_at');
            $t->timestampTz('end_at')->nullable();
            $t->string('state')->default('draft');
            $t->foreignId('created_by')->constrained('users');
            $t->foreignId('approved_by')->nullable()->constrained('users');
            $t->timestampTz('approved_at')->nullable();
            $t->timestampsTz();
            $t->index(['seller_id', 'state', 'start_at']);
        });
        Schema::create('commission_calculations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_item_id')->constrained();
            $t->foreignId('rule_version_id')->nullable()->constrained('commission_rule_versions');
            $t->foreignId('policy_version_id')->nullable()->constrained('finance_policy_versions');
            $t->unsignedInteger('calculation_version')->default(1);
            $t->decimal('basis_amount', 12, 2);
            $t->decimal('commission_amount', 12, 2);
            $t->decimal('seller_proceeds', 12, 2);
            $t->string('currency', 3);
            $t->json('snapshot_json');
            $t->timestampTz('created_at');
            $t->unique(['order_item_id', 'calculation_version']);
        });
        Schema::table('ledger_accounts', function (Blueprint $t) {
            $t->string('code')->nullable()->unique();
            $t->string('normal_side')->default('credit');
            $t->string('status')->default('active');
        });
        Schema::table('ledger_transactions', function (Blueprint $t) {
            $t->string('event_key')->nullable()->unique();
            $t->string('source_type')->nullable();
            $t->string('source_id')->nullable();
            $t->string('currency', 3)->nullable();
            $t->string('posting_status')->default('posted');
            $t->timestampTz('posted_at')->nullable();
            $t->foreignId('reverses_transaction_id')->nullable()->constrained('ledger_transactions');
            $t->index(['source_type', 'source_id']);
        });
        Schema::table('ledger_entries', function (Blueprint $t) {
            $t->string('memo', 250)->nullable();
            $t->foreignId('order_item_id')->nullable()->constrained('order_items');
        });
        Schema::create('seller_balance_projections', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained();
            $t->string('currency', 3);
            foreach (['pending_amount', 'held_amount', 'available_amount', 'in_transit_amount', 'debt_amount'] as $f) {
                $t->decimal($f, 12, 2)->default(0);
            }$t->unsignedBigInteger('ledger_checkpoint')->default(0);
            $t->timestampsTz();
            $t->unique(['seller_id', 'currency']);
        });
        Schema::create('balance_holds', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained();
            $t->string('currency', 3);
            $t->foreignId('order_item_id')->nullable()->constrained();
            $t->string('reason');
            $t->decimal('amount', 12, 2);
            $t->timestampTz('release_at')->nullable();
            $t->string('status')->default('active');
            $t->foreignId('created_by')->nullable()->constrained('users');
            $t->string('dedupe_key')->unique();
            $t->foreignId('transaction_id')->nullable()->constrained('ledger_transactions');
            $t->timestampTz('released_at')->nullable();
            $t->timestampsTz();
            $t->index(['seller_id', 'currency', 'status']);
        });
        Schema::create('hold_allocations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('hold_id')->constrained('balance_holds');
            $t->foreignId('order_item_id')->nullable()->constrained();
            $t->string('source_bucket');
            $t->decimal('amount', 12, 2);
        });
        Schema::table('seller_payment_accounts', function (Blueprint $t) {
            $t->string('capability_status')->default('unverified');
            $t->string('country', 2)->nullable();
            $t->string('payout_currency', 3)->nullable();
            $t->string('verification_status')->default('pending');
            $t->json('capabilities')->nullable();
            $t->timestampTz('verified_at')->nullable();
            $t->unique(['seller_id', 'provider', 'payout_currency'], 'seller_provider_currency_unique');
        });
        Schema::create('payout_batches', function (Blueprint $t) {
            $t->id();
            $t->string('currency', 3);
            $t->foreignId('policy_version')->constrained('finance_policy_versions');
            $t->timestampTz('scheduled_at');
            $t->string('approval_status')->default('draft');
            $t->foreignId('created_by')->constrained('users');
            $t->foreignId('approved_by')->nullable()->constrained('users');
            $t->string('status')->default('dry_run');
            $t->string('idempotency_key')->unique();
            $t->string('request_hash', 64);
            $t->string('approval_signature', 64)->nullable();
            $t->json('candidate_snapshot');
            $t->timestampsTz();
        });
        Schema::table('payouts', function (Blueprint $t) {
            $t->foreignId('batch_id')->nullable()->constrained('payout_batches');
            $t->string('provider')->default('legacy');
            $t->string('provider_transfer_id')->nullable()->unique();
            $t->string('provider_payout_id')->nullable()->unique();
            $t->string('transfer_state')->nullable();
            $t->string('payout_state')->nullable();
            $t->unsignedInteger('attempt_count')->default(0);
            $t->string('failure_code')->nullable();
            $t->timestampTz('requested_at')->nullable();
            $t->timestampTz('settled_at')->nullable();
            $t->string('request_fingerprint', 64)->nullable();
            $t->boolean('reserved')->default(false);
            $t->index(['seller_id', 'currency', 'status']);
            $t->unique(['batch_id', 'seller_id', 'currency']);
        });
        Schema::create('payout_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('payout_id')->nullable()->constrained();
            $t->string('provider_event_id')->unique();
            $t->string('type');
            $t->json('payload_reference');
            $t->timestampTz('recorded_at');
        });
        Schema::create('finance_event_postings', function (Blueprint $t) {
            $t->id();
            $t->foreignId('financial_event_id')->unique()->constrained('financial_events');
            $t->string('status')->default('pending');
            $t->string('error_code')->nullable();
            $t->timestampTz('posted_at')->nullable();
            $t->timestampsTz();
        });
        Schema::create('finance_exceptions', function (Blueprint $t) {
            $t->id();
            $t->string('dedupe_key')->unique();
            $t->foreignId('seller_id')->nullable()->constrained();
            $t->string('currency', 3);
            $t->string('category');
            $t->string('severity')->default('warning');
            $t->string('status')->default('open');
            $t->string('next_action');
            $t->foreignId('assigned_to')->nullable()->constrained('users');
            $t->text('resolution_reason')->nullable();
            $t->timestampTz('resolved_at')->nullable();
            $t->timestampsTz();
        });
        Schema::create('finance_cost_facts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_item_id')->constrained();
            $t->string('external_reference')->unique();
            $t->string('kind');
            $t->string('payer');
            $t->decimal('amount', 12, 2);
            $t->decimal('estimated_amount', 12, 2);
            $t->decimal('variance', 12, 2);
            $t->string('currency', 3);
            $t->string('source_checksum', 64);
            $t->foreignId('transaction_id')->constrained('ledger_transactions');
            $t->timestampTz('created_at');
        });
        Schema::create('financial_adjustments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained();
            $t->foreignId('order_item_id')->nullable()->constrained();
            $t->string('reason_code');
            $t->text('reason');
            $t->decimal('amount', 12, 2);
            $t->string('currency', 3);
            $t->foreignId('created_by')->constrained('users');
            $t->foreignId('approved_by')->nullable()->constrained('users');
            $t->string('approval_ref')->nullable();
            $t->string('status')->default('draft');
            $t->foreignId('resulting_transaction_id')->nullable()->constrained('ledger_transactions');
            $t->string('idempotency_key')->unique();
            $t->timestampsTz();
        });
        Schema::create('disputes', function (Blueprint $t) {
            $t->id();
            $t->foreignId('payment_id')->constrained();
            $t->foreignId('seller_id')->nullable()->constrained();
            $t->string('provider_dispute_id')->unique();
            $t->decimal('amount', 12, 2);
            $t->string('currency', 3);
            $t->string('stage');
            $t->string('reason');
            $t->timestampTz('deadline')->nullable();
            $t->string('final_outcome')->nullable();
            $t->text('evidence_note')->nullable();
            $t->timestampsTz();
        });
        Schema::create('dispute_allocations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('dispute_id')->constrained();
            $t->foreignId('order_item_id')->constrained();
            $t->decimal('liability_amount', 12, 2);
            $t->decimal('held_amount', 12, 2);
            $t->decimal('lost_amount', 12, 2)->default(0);
            $t->decimal('lost_gross', 12, 2)->default(0);
            $t->json('financial_parts')->nullable();
            $t->unique(['dispute_id', 'order_item_id']);
        });
        Schema::create('refund_finance_allocations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('refund_item_id')->unique()->constrained('refund_items');
            $t->decimal('seller_amount', 12, 2);
            $t->decimal('commission_amount', 12, 2);
            $t->decimal('tax_amount', 12, 2);
            $t->decimal('shipping_amount', 12, 2);
            $t->decimal('dispute_offset', 12, 2)->default(0);
            $t->decimal('gross_amount', 12, 2);
            $t->decimal('recognized_gross', 12, 2);
            $t->foreignId('transaction_id')->constrained('ledger_transactions');
        });
        Schema::create('reconciliation_runs', function (Blueprint $t) {
            $t->id();
            $t->string('provider');
            $t->string('currency', 3);
            $t->date('period_start');
            $t->date('period_end');
            $t->string('source_statement_ref')->unique();
            $t->string('source_checksum', 64);
            $t->string('state')->default('review');
            $t->unsignedInteger('matched_count')->default(0);
            $t->decimal('variance_total', 12, 2)->default(0);
            $t->foreignId('created_by')->constrained('users');
            $t->foreignId('reviewed_by')->nullable()->constrained('users');
            $t->timestampTz('reviewed_at')->nullable();
            $t->timestampsTz();
        });
        Schema::create('reconciliation_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('run_id')->constrained('reconciliation_runs');
            $t->string('internal_event_ref')->nullable();
            $t->string('provider_event_ref');
            $t->string('kind');
            $t->decimal('expected_amount', 12, 2);
            $t->decimal('actual_amount', 12, 2);
            $t->decimal('variance', 12, 2);
            $t->string('match_status');
            $t->string('reason');
            $t->foreignId('assigned_to')->nullable()->constrained('users');
            $t->text('resolution_reason')->nullable();
            $t->foreignId('resolved_by')->nullable()->constrained('users');
            $t->timestampTz('resolved_at')->nullable();
            $t->unique(['run_id', 'provider_event_ref']);
        });
        Schema::create('seller_statements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained();
            $t->string('currency', 3);
            $t->date('period_start');
            $t->date('period_end');
            $t->unsignedBigInteger('ledger_checkpoint');
            $t->string('storage_key');
            $t->string('checksum', 64);
            $t->timestampTz('generated_at');
            $t->string('status')->default('ready');
            $t->unique(['seller_id', 'currency', 'period_start', 'period_end', 'ledger_checkpoint'], 'statement_checkpoint_unique');
        });
        Schema::create('mock_finance_records', function (Blueprint $t) {
            $t->string('record_key')->primary();
            $t->string('external_id')->unique();
            $t->string('request_hash', 64);
            $t->json('payload');
            $t->timestampTz('created_at');
        });
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_accounts_check');
            DB::statement("ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_check CHECK ((type LIKE 'seller_%' AND seller_id IS NOT NULL) OR (type NOT LIKE 'seller_%' AND seller_id IS NULL))");
            DB::unprepared(<<<'SQL'
CREATE OR REPLACE FUNCTION verify_phase7_header() RETURNS trigger AS $$
DECLARE n integer; c integer; balance numeric; current_sealed boolean; current_currency text;
BEGIN
SELECT sealed,currency INTO current_sealed,current_currency FROM ledger_transactions WHERE id=NEW.id;
IF current_currency IS NULL THEN RETURN NULL; END IF;
SELECT COUNT(*), COUNT(DISTINCT currency), COALESCE(SUM(debit-credit),0) INTO n,c,balance FROM ledger_entries WHERE transaction_id=NEW.id;
IF current_sealed=false OR n<2 OR c<>1 OR balance<>0 OR EXISTS(SELECT 1 FROM ledger_entries WHERE transaction_id=NEW.id AND currency<>current_currency) THEN RAISE EXCEPTION 'invalid phase7 journal'; END IF;
RETURN NULL; END; $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER phase7_balanced_header AFTER INSERT OR UPDATE ON ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_phase7_header();
CREATE OR REPLACE FUNCTION protect_approved_finance_rule() RETURNS trigger AS $$ BEGIN IF OLD.state='approved' THEN RAISE EXCEPTION 'Approved financial policies are immutable'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER approved_commission_immutable BEFORE UPDATE OR DELETE ON commission_rule_versions FOR EACH ROW EXECUTE FUNCTION protect_approved_finance_rule();
CREATE TRIGGER approved_policy_immutable BEFORE UPDATE OR DELETE ON finance_policy_versions FOR EACH ROW EXECUTE FUNCTION protect_approved_finance_rule();
SQL);
            foreach (['commission_calculations', 'finance_cost_facts', 'refund_finance_allocations', 'payout_events'] as $table) {
                DB::statement("CREATE TRIGGER {$table}_immutable BEFORE UPDATE OR DELETE ON {$table} FOR EACH ROW EXECUTE FUNCTION immutable_finance()");
            }
        }
    }

    public function down(): void
    {
        if (DB::table('ledger_accounts')->where('account_key', 'like', 'finance:%')->exists()) {
            throw new RuntimeException('Export and preserve posted Phase 7 journals before downgrade.');
        }
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP TRIGGER IF EXISTS phase7_balanced_header ON ledger_transactions');
            DB::statement('DROP FUNCTION IF EXISTS verify_phase7_header()');
        }
        foreach (['mock_finance_records', 'seller_statements', 'reconciliation_items', 'reconciliation_runs', 'refund_finance_allocations', 'dispute_allocations', 'disputes', 'financial_adjustments', 'finance_cost_facts', 'finance_exceptions', 'finance_event_postings', 'payout_events'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('payouts', function (Blueprint $t) {
            $t->dropUnique(['batch_id', 'seller_id', 'currency']);
            $t->dropIndex(['seller_id', 'currency', 'status']);
            $t->dropConstrainedForeignId('batch_id');
            $t->dropColumn(['provider', 'provider_transfer_id', 'provider_payout_id', 'transfer_state', 'payout_state', 'attempt_count', 'failure_code', 'requested_at', 'settled_at', 'request_fingerprint', 'reserved']);
        });
        Schema::dropIfExists('payout_batches');

        Schema::table('seller_payment_accounts', function (Blueprint $t) {
            $t->dropUnique('seller_provider_currency_unique');
            $t->dropColumn(['capability_status', 'country', 'payout_currency', 'verification_status', 'capabilities', 'verified_at']);
        });
        Schema::dropIfExists('hold_allocations');
        Schema::dropIfExists('balance_holds');
        Schema::dropIfExists('seller_balance_projections');
        Schema::table('ledger_entries', function (Blueprint $t) {
            $t->dropConstrainedForeignId('order_item_id');
            $t->dropColumn('memo');
        });
        Schema::table('ledger_transactions', function (Blueprint $t) {
            $t->dropIndex(['source_type', 'source_id']);
            $t->dropConstrainedForeignId('reverses_transaction_id');
            $t->dropColumn(['event_key', 'source_type', 'source_id', 'currency', 'posting_status', 'posted_at']);
        });
        Schema::table('ledger_accounts', fn (Blueprint $t) => $t->dropColumn(['code', 'normal_side', 'status']));
        Schema::dropIfExists('commission_calculations');
        Schema::dropIfExists('commission_rule_versions');
        Schema::dropIfExists('finance_policy_versions');
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP FUNCTION IF EXISTS protect_approved_finance_rule()');
            DB::statement('ALTER TABLE ledger_accounts DROP CONSTRAINT ledger_accounts_check');
            DB::statement("ALTER TABLE ledger_accounts ADD CONSTRAINT ledger_accounts_check CHECK ((type='seller_payable' AND seller_id IS NOT NULL) OR (type<>'seller_payable' AND seller_id IS NULL))");
        }
    }
};
