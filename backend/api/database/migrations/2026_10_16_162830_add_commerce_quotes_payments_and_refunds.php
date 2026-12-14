<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('carts', function (Blueprint $t) {
            $t->foreignId('user_id')->nullable()->change();
            $t->string('guest_token_hash', 64)->nullable()->unique();
            $t->string('market', 2)->default('US');
            $t->string('status')->default('active');
            $t->unsignedInteger('version')->default(1);
            $t->timestampTz('expires_at')->nullable();
        });
        Schema::table('checkout_sessions', function (Blueprint $t) {
            $t->foreignId('cart_id')->nullable()->constrained()->restrictOnDelete();
            $t->unsignedInteger('cart_version')->nullable();
            $t->unsignedInteger('quote_version')->default(1);
            $t->string('market', 2)->default('US');
            $t->string('channel')->default('web');
            $t->timestampTz('expires_at')->nullable();
            $t->string('failure_code')->nullable();
            $t->text('hosted_url')->nullable();
        });
        Schema::create('checkout_quotes', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignId('cart_id')->constrained()->restrictOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->restrictOnDelete();
            $t->unsignedInteger('cart_version');
            $t->string('currency', 3);
            $t->string('market', 2);
            $t->string('channel');
            $t->text('snapshot');
            $t->string('fingerprint', 64);
            $t->timestampTz('priced_at');
            $t->timestampTz('expires_at');
        });
        Schema::table('checkout_sessions', function (Blueprint $t) {
            $t->uuid('quote_id')->nullable()->unique();
            $t->foreign('quote_id')->references('id')->on('checkout_quotes')->restrictOnDelete();
        });
        Schema::create('checkout_quote_items', function (Blueprint $t) {
            $t->id();
            $t->uuid('quote_id');
            $t->foreign('quote_id')->references('id')->on('checkout_quotes')->restrictOnDelete();
            $t->foreignId('sku_id')->constrained()->restrictOnDelete();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->unsignedInteger('quantity');
            foreach (['base_unit_price', 'effective_unit_price', 'discount_amount', 'tax_amount', 'shipping_amount', 'line_total'] as $field) {
                $t->decimal($field, 12, 2);
            } $t->string('price_version', 200);
        });
        Schema::table('orders', function (Blueprint $t) {
            $t->timestampTz('placed_at')->nullable();
        });
        Schema::table('order_status_history', function (Blueprint $t) {
            $t->text('reason')->nullable();
        });
        Schema::table('payments', function (Blueprint $t) {
            $t->uuid('checkout_session_id')->nullable()->unique();
            $t->foreign('checkout_session_id')->references('id')->on('checkout_sessions')->restrictOnDelete();
            $t->string('provider_intent_id')->nullable()->unique();
            $t->timestampTz('captured_at')->nullable();
            $t->string('failure_code')->nullable();
            $t->decimal('refunded_amount', 12, 2)->default(0);
        });
        Schema::create('payment_attempts', function (Blueprint $t) {
            $t->id();
            $t->uuid('checkout_session_id');
            $t->foreign('checkout_session_id')->references('id')->on('checkout_sessions')->restrictOnDelete();
            $t->string('provider_request_key')->unique();
            $t->string('provider_reference')->nullable();
            $t->string('status');
            $t->timestampTz('attempted_at');
            $t->string('failure_code')->nullable();
        });
        Schema::table('payment_events', function (Blueprint $t) {
            $t->jsonb('normalized_payload')->nullable();
            $t->string('payload_hash', 64)->nullable();
            $t->string('processing_status')->default('received');
            $t->unsignedInteger('attempts')->default(0);
            $t->string('last_error')->nullable();
            $t->timestampTz('received_at')->nullable();
        });
        Schema::table('refunds', function (Blueprint $t) {
            $t->foreignId('requested_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->timestampTz('requested_at')->nullable();
            $t->timestampTz('submitted_at')->nullable();
            $t->timestampTz('completed_at')->nullable();
            $t->unsignedInteger('version')->default(1);
            $t->string('failure_code')->nullable();
        });
        Schema::create('coupon_reservations', function (Blueprint $t) {
            $t->id();
            $t->foreignId('coupon_id')->nullable()->constrained()->restrictOnDelete();
            $t->foreignId('promotion_id')->constrained()->restrictOnDelete();
            $t->foreignId('customer_id')->constrained('users')->restrictOnDelete();
            $t->uuid('checkout_session_id');
            $t->unique(['checkout_session_id', 'promotion_id']);
            $t->foreign('checkout_session_id')->references('id')->on('checkout_sessions')->restrictOnDelete();
            $t->string('status')->default('reserved');
            $t->decimal('amount', 12, 2);
            $t->timestampTz('expires_at');
            $t->timestampsTz();
        });
        Schema::create('promotion_redemptions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('promotion_id')->constrained()->restrictOnDelete();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->foreignId('customer_id')->constrained('users')->restrictOnDelete();
            $t->timestampTz('redeemed_at');
            $t->unique(['promotion_id', 'order_id']);
        });
        Schema::table('coupon_redemptions', function (Blueprint $t) {
            $t->dropUnique(['coupon_id', 'user_id']);
            $t->uuid('checkout_session_id')->nullable()->unique();
            $t->foreign('checkout_session_id')->references('id')->on('checkout_sessions')->restrictOnDelete();
            $t->decimal('amount', 12, 2)->default(0);
            $t->string('status')->default('redeemed');
            $t->timestampTz('redeemed_at')->nullable();
        });
        Schema::create('financial_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->foreignId('payment_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('event_type');
            $t->decimal('amount', 12, 2);
            $t->string('currency', 3);
            $t->string('external_reference')->unique();
            $t->timestampTz('created_at');
        });
        Schema::create('commerce_idempotency_keys', function (Blueprint $t) {
            $t->id();
            $t->string('key_hash', 64)->unique();
            $t->string('actor_scope');
            $t->string('operation');
            $t->string('request_fingerprint', 64);
            $t->string('result_reference')->nullable();
            $t->timestampTz('expires_at');
        });
        Schema::create('commerce_settings', function (Blueprint $t) {
            $t->id();
            $t->unsignedInteger('version')->default(1);
            $t->unsignedInteger('max_items')->default(50);
            $t->unsignedInteger('quote_ttl_seconds')->default(900);
            $t->decimal('max_total', 12, 2)->default(999999.99);
            $t->boolean('checkout_enabled')->default(true);
            $t->timestampsTz();
        });
        DB::table('commerce_settings')->insert(['id' => 1, 'version' => 1, 'max_items' => 50, 'quote_ttl_seconds' => 900, 'max_total' => '999999.99', 'checkout_enabled' => true, 'created_at' => now(), 'updated_at' => now()]);
        if (DB::getDriverName() === 'pgsql') {
            foreach (['checkout_quotes', 'checkout_quote_items', 'financial_events', 'order_status_history'] as $table) {
                DB::statement("CREATE TRIGGER {$table}_immutable BEFORE UPDATE OR DELETE ON {$table} FOR EACH ROW EXECUTE FUNCTION immutable_finance()");
            }
            DB::statement('ALTER TABLE checkout_quote_items ADD CONSTRAINT quote_items_valid CHECK (quantity BETWEEN 1 AND 20 AND base_unit_price >=0 AND effective_unit_price >=0 AND discount_amount >=0 AND tax_amount >=0 AND shipping_amount >=0 AND line_total >=0)');
            DB::statement("ALTER TABLE financial_events ADD CONSTRAINT financial_events_valid CHECK (amount >=0 AND currency IN ('USD','CAD'))");
            DB::statement('ALTER TABLE payments ADD CONSTRAINT payments_refund_bounds CHECK (refunded_amount >=0 AND refunded_amount <= amount)');
            DB::statement('ALTER TABLE commerce_settings ADD CONSTRAINT commerce_settings_bounds CHECK (max_items BETWEEN 1 AND 50 AND quote_ttl_seconds BETWEEN 60 AND 1800 AND max_total BETWEEN 0.01 AND 99999999.99)');
        }
    }

    public function down(): void
    {
        if (DB::table('carts')->whereNull('user_id')->exists() || DB::table('coupon_redemptions')->select('coupon_id', 'user_id')->groupBy('coupon_id', 'user_id')->havingRaw('COUNT(*) > 1')->exists()) {
            throw new RuntimeException('Export guest carts and repeated coupon usage before downgrade; restore the backup when these records must be preserved.');
        }
        // Historical snapshots must be exported before downgrading this phase.
        Schema::dropIfExists('promotion_redemptions');
        Schema::dropIfExists('commerce_settings');
        Schema::dropIfExists('commerce_idempotency_keys');
        Schema::dropIfExists('financial_events');
        Schema::dropIfExists('coupon_reservations');
        Schema::table('coupon_redemptions', function (Blueprint $t) {
            $t->dropForeign(['checkout_session_id']);
            $t->dropUnique(['checkout_session_id']);
            $t->dropColumn(['checkout_session_id', 'amount', 'status', 'redeemed_at']);
        });
        Schema::table('refunds', function (Blueprint $t) {
            $t->dropConstrainedForeignId('requested_by');
            $t->dropConstrainedForeignId('approved_by');
            $t->dropColumn(['requested_at', 'submitted_at', 'completed_at', 'version', 'failure_code']);
        });
        Schema::table('payment_events', fn (Blueprint $t) => $t->dropColumn(['normalized_payload', 'payload_hash', 'processing_status', 'attempts', 'last_error', 'received_at']));
        Schema::dropIfExists('payment_attempts');
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE payments DROP CONSTRAINT payments_refund_bounds');
            DB::statement('DROP TRIGGER IF EXISTS order_status_history_immutable ON order_status_history');
        }
        Schema::table('payments', function (Blueprint $t) {
            $t->dropForeign(['checkout_session_id']);
            $t->dropUnique(['checkout_session_id']);
            $t->dropColumn(['checkout_session_id', 'provider_intent_id', 'captured_at', 'failure_code', 'refunded_amount']);
        });
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn('placed_at'));
        Schema::table('order_status_history', fn (Blueprint $t) => $t->dropColumn('reason'));
        Schema::table('checkout_sessions', function (Blueprint $t) {
            $t->dropForeign(['quote_id']);
            $t->dropUnique(['quote_id']);
            $t->dropConstrainedForeignId('cart_id');
            $t->dropColumn(['quote_id', 'cart_version', 'quote_version', 'market', 'channel', 'expires_at', 'failure_code', 'hosted_url']);
        });
        Schema::dropIfExists('checkout_quote_items');
        Schema::dropIfExists('checkout_quotes');
        Schema::table('carts', function (Blueprint $t) {
            $t->dropUnique(['guest_token_hash']);
            $t->dropColumn(['guest_token_hash', 'market', 'status', 'version', 'expires_at']);
        });
        Schema::table('carts', fn (Blueprint $t) => $t->foreignId('user_id')->nullable(false)->change());
        Schema::table('coupon_redemptions', fn (Blueprint $t) => $t->unique(['coupon_id', 'user_id']));
    }
};
