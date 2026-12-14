<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ledger_transactions', function (Blueprint $t) {
            $t->boolean('sealed')->default(true);
            $t->string('request_hash', 64)->nullable();
            $t->unique('reversal_of', 'ledger_reversal_unique');
        });
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }
        DB::statement('DROP TRIGGER IF EXISTS immutable_ledger_transactions ON ledger_transactions');
        DB::statement('CREATE TRIGGER immutable_ledger_accounts BEFORE UPDATE OR DELETE ON ledger_accounts FOR EACH ROW EXECUTE FUNCTION immutable_finance()');
        DB::unprepared(<<<'SQL'
CREATE OR REPLACE FUNCTION guard_ledger_transaction() RETURNS trigger AS $$
BEGIN
IF TG_OP='UPDATE' AND OLD.sealed=false AND NEW.sealed=true AND (to_jsonb(NEW)-'sealed')=(to_jsonb(OLD)-'sealed') THEN RETURN NEW; END IF;
RAISE EXCEPTION 'immutable ledger transaction';
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER ledger_transaction_seal BEFORE UPDATE OR DELETE ON ledger_transactions FOR EACH ROW EXECUTE FUNCTION guard_ledger_transaction();
CREATE OR REPLACE FUNCTION guard_ledger_append() RETURNS trigger AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM ledger_transactions WHERE id=NEW.transaction_id AND sealed=false) THEN RAISE EXCEPTION 'transaction is sealed'; END IF;
RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER ledger_append BEFORE INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION guard_ledger_append();
CREATE OR REPLACE FUNCTION guard_order_snapshot() RETURNS trigger AS $$
BEGIN
IF TG_TABLE_NAME='orders' THEN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-ARRAY['status','payment_status','updated_at'])<>(to_jsonb(OLD)-ARRAY['status','payment_status','updated_at']) THEN RAISE EXCEPTION 'immutable order snapshot'; END IF;
ELSE
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-ARRAY['fulfillment_status','refunded_amount','updated_at'])<>(to_jsonb(OLD)-ARRAY['fulfillment_status','refunded_amount','updated_at']) THEN RAISE EXCEPTION 'immutable order item snapshot'; END IF;
END IF;
RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER order_snapshot BEFORE UPDATE OR DELETE ON orders FOR EACH ROW EXECUTE FUNCTION guard_order_snapshot();
CREATE TRIGGER order_item_snapshot BEFORE UPDATE OR DELETE ON order_items FOR EACH ROW EXECUTE FUNCTION guard_order_snapshot();
SQL);
        foreach (['cart_items' => 'quantity BETWEEN 1 AND 20', 'order_items' => 'quantity BETWEEN 1 AND 20 AND unit_price >= 0 AND taxes >= 0 AND discounts >= 0 AND refunded_amount >= 0 AND refunded_amount <= item_total', 'commission_rules' => 'rate_bps BETWEEN 0 AND 10000', 'reviews' => 'stars BETWEEN 1 AND 5', 'coupons' => 'redeemed >= 0 AND redeemed <= max_redemptions', 'rights_grants' => 'valid_until IS NULL OR valid_until >= valid_from', 'orders' => 'subtotal >= 0 AND taxes >= 0 AND shipping >= 0 AND discounts >= 0 AND total=subtotal+taxes+shipping-discounts'] as $table => $check) {
            DB::statement("ALTER TABLE $table ADD CONSTRAINT {$table}_valid_values CHECK ($check)");
        }
        $foreignKeys = DB::select("SELECT DISTINCT tc.table_name,kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name=kcu.constraint_name AND tc.table_schema=kcu.table_schema WHERE tc.constraint_type='FOREIGN KEY' AND tc.table_schema='public'");
        foreach ($foreignKeys as $key) {
            $name = substr($key->table_name.'_'.$key->column_name.'_fk_index', 0, 63);
            DB::statement('CREATE INDEX IF NOT EXISTS "'.$name.'" ON "'.$key->table_name.'" ("'.$key->column_name.'")');
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP TRIGGER IF EXISTS ledger_transaction_seal ON ledger_transactions');
            DB::statement('DROP TRIGGER IF EXISTS immutable_ledger_accounts ON ledger_accounts');
            DB::statement('DROP TRIGGER IF EXISTS ledger_append ON ledger_entries');
            DB::statement('DROP TRIGGER IF EXISTS order_snapshot ON orders');
            DB::statement('DROP TRIGGER IF EXISTS order_item_snapshot ON order_items');
            foreach (['guard_ledger_transaction', 'guard_ledger_append', 'guard_order_snapshot'] as $function) {
                DB::statement("DROP FUNCTION IF EXISTS $function()");
            }
            foreach (['cart_items', 'order_items', 'commission_rules', 'reviews', 'coupons', 'rights_grants', 'orders'] as $table) {
                DB::statement("ALTER TABLE $table DROP CONSTRAINT IF EXISTS {$table}_valid_values");
            }
            DB::statement('CREATE TRIGGER immutable_ledger_transactions BEFORE UPDATE OR DELETE ON ledger_transactions FOR EACH ROW EXECUTE FUNCTION immutable_finance()');
        }
        if (Schema::hasIndex('ledger_transactions', 'ledger_reversal_unique')) {
            Schema::table('ledger_transactions', fn (Blueprint $t) => $t->dropUnique('ledger_reversal_unique'));
        }
        Schema::table('ledger_transactions', fn (Blueprint $t) => $t->dropColumn(['sealed', 'request_hash']));
    }
};
