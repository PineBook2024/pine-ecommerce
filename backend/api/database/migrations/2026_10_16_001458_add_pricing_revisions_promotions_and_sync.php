<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('price_revisions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('sku_id')->constrained()->restrictOnDelete();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->string('currency', 3);
            $t->decimal('old_amount', 12, 2)->nullable();
            $t->decimal('proposed_amount', 12, 2);
            $t->decimal('compare_at_amount', 12, 2)->nullable();
            $t->text('justification');
            $t->string('status')->default('draft')->index();
            $t->unsignedInteger('version')->default(1);
            $t->unsignedInteger('base_version');
            $t->foreignId('submitted_by')->constrained('users')->restrictOnDelete();
            $t->foreignId('decided_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->timestampTz('decided_at')->nullable();
            $t->timestampTz('submitted_at')->nullable();
            $t->timestampTz('effective_at');
            $t->text('decision_reason')->nullable();
            $t->string('change_source', 20);
            $t->timestampsTz();
            $t->index(['seller_id', 'status', 'id']);
        });
        Schema::table('edition_prices', function (Blueprint $t) {
            $t->unsignedInteger('version')->default(0);
            $t->timestampTz('effective_until')->nullable();
            $t->foreignId('source_revision_id')->nullable()->constrained('price_revisions')->restrictOnDelete();
            $t->index(['sku_id', 'currency', 'effective_from']);
        });
        if (DB::getDriverName() === 'sqlite') {
            DB::statement('DROP INDEX IF EXISTS edition_prices_active_unique');
            DB::statement('CREATE UNIQUE INDEX edition_prices_active_unique ON edition_prices (sku_id,currency) WHERE active = true');
        }
        Schema::table('price_history', function (Blueprint $t) {
            $t->foreignId('revision_id')->nullable()->constrained('price_revisions')->restrictOnDelete();
            $t->string('change_source', 20)->default('legacy');
            $t->text('reason')->nullable();
            $t->timestampTz('approved_at')->nullable();
            $t->timestampTz('effective_at')->nullable();
        });
        Schema::create('pricing_policies', function (Blueprint $t) {
            $t->id();
            $t->string('scope')->default('platform');
            $t->foreignId('seller_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('format')->nullable();
            $t->string('currency', 3);
            $t->decimal('min_price', 12, 2)->nullable();
            $t->decimal('max_price', 12, 2)->nullable();
            $t->boolean('approval_required')->default(true);
            $t->unsignedInteger('version')->default(1);
            $t->timestampTz('effective_from');
            $t->timestampTz('effective_to')->nullable();
            $t->timestampsTz();
        });
        foreach (['USD', 'CAD'] as $currency) {
            DB::table('pricing_policies')->insert(['currency' => $currency, 'min_price' => '0.01', 'max_price' => '99999999.99', 'effective_from' => now(), 'created_at' => now(), 'updated_at' => now()]);
        }
        Schema::create('promotions', function (Blueprint $t) {
            $t->id();
            $t->string('owner_type');
            $t->foreignId('seller_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('name', 160);
            $t->string('discount_type');
            $t->decimal('discount_value', 12, 2);
            $t->string('currency', 3)->nullable();
            $t->decimal('min_price', 12, 2)->nullable();
            $t->decimal('max_discount', 12, 2)->nullable();
            $t->timestampTz('starts_at');
            $t->timestampTz('ends_at');
            $t->string('status')->default('draft')->index();
            $t->integer('priority')->default(0);
            $t->string('stacking_rule')->default('none');
            $t->unsignedInteger('max_uses')->nullable();
            $t->unsignedInteger('per_customer_limit')->nullable();
            $t->unsignedInteger('version')->default(1);
            $t->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $t->foreignId('approved_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->timestampTz('approved_at')->nullable();
            $t->timestampsTz();
        });
        Schema::create('promotion_targets', function (Blueprint $t) {
            $t->id();
            $t->foreignId('promotion_id')->constrained()->restrictOnDelete();
            $t->string('target_type');
            $t->unsignedBigInteger('target_id');
            $t->unique(['promotion_id', 'target_type', 'target_id']);
        });
        Schema::table('coupons', function (Blueprint $t) {
            $t->foreignId('promotion_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('normalized_code')->nullable()->unique();
            $t->string('status')->default('disabled');
            $t->unsignedInteger('per_customer_limit')->nullable();
            $t->timestampTz('valid_from')->nullable();
            $t->timestampTz('valid_until')->nullable();
        });
        Schema::create('pricing_audit_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('sku_id')->nullable()->constrained()->restrictOnDelete();
            $t->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $t->string('event_type');
            $t->uuid('request_id')->nullable();
            $t->jsonb('payload_summary');
            $t->timestampTz('occurred_at');
        });
        Schema::create('pricing_sync_events', function (Blueprint $t) {
            $t->id();
            $t->string('event_key')->unique();
            $t->foreignId('sku_id')->nullable()->constrained()->restrictOnDelete();
            $t->foreignId('book_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('currency', 3)->nullable();
            $t->unsignedInteger('version');
            $t->timestampTz('published_at');
            $t->timestampTz('delivered_at')->nullable();
            $t->unsignedInteger('attempts')->default(0);
            $t->string('last_error')->nullable();
        });
        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE price_revisions ADD CONSTRAINT price_revisions_values CHECK (currency IN ('USD','CAD') AND proposed_amount BETWEEN 0.01 AND 99999999.99 AND (compare_at_amount IS NULL OR compare_at_amount >= proposed_amount))");
            DB::statement('ALTER TABLE edition_prices ADD CONSTRAINT price_period_order CHECK (effective_until IS NULL OR effective_until >= effective_from)');
            DB::statement("ALTER TABLE pricing_policies ADD CONSTRAINT pricing_policy_values CHECK (currency IN ('USD','CAD') AND approval_required = true AND (min_price IS NULL OR min_price >= 0.01) AND (max_price IS NULL OR max_price <= 99999999.99) AND (min_price IS NULL OR max_price IS NULL OR min_price <= max_price) AND (effective_to IS NULL OR effective_to > effective_from))");
            DB::statement("ALTER TABLE promotions ADD CONSTRAINT promotion_values CHECK (ends_at > starts_at AND discount_value >= 0 AND discount_value <= 99999999.99 AND (discount_type <> 'percent_off' OR discount_value <= 100) AND (currency IS NULL OR currency IN ('USD','CAD')) AND (discount_type <> 'fixed_amount_off' OR currency IS NOT NULL) AND stacking_rule IN ('none','stack') AND (max_discount IS NULL OR max_discount >= 0) AND (min_price IS NULL OR min_price >= 0))");
            DB::statement('CREATE TRIGGER pricing_audit_immutable BEFORE UPDATE OR DELETE ON pricing_audit_events FOR EACH ROW EXECUTE FUNCTION immutable_finance()');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('pricing_sync_events');
        Schema::dropIfExists('pricing_audit_events');
        Schema::table('coupons', function (Blueprint $t) {
            $t->dropConstrainedForeignId('promotion_id');
            $t->dropUnique(['normalized_code']);
            $t->dropColumn(['normalized_code', 'status', 'per_customer_limit', 'valid_from', 'valid_until']);
        });
        Schema::dropIfExists('promotion_targets');
        Schema::dropIfExists('promotions');
        Schema::dropIfExists('pricing_policies');
        Schema::table('price_history', function (Blueprint $t) {
            $t->dropConstrainedForeignId('revision_id');
            $t->dropColumn(['change_source', 'reason', 'approved_at', 'effective_at']);
        });
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE edition_prices DROP CONSTRAINT IF EXISTS price_period_order');
        }
        Schema::table('edition_prices', function (Blueprint $t) {
            $t->dropConstrainedForeignId('source_revision_id');
            $t->dropIndex(['sku_id', 'currency', 'effective_from']);
            $t->dropColumn(['version', 'effective_until']);
        });
        if (DB::getDriverName() === 'sqlite') {
            DB::statement('DROP INDEX IF EXISTS edition_prices_active_unique');
            DB::statement('CREATE UNIQUE INDEX edition_prices_active_unique ON edition_prices (sku_id,currency) WHERE active = true');
        }
        Schema::dropIfExists('price_revisions');
    }
};
