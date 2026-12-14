<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->string('status')->default('active');
            $t->text('two_factor_secret')->nullable();
            $t->timestampTz('two_factor_confirmed_at')->nullable();
        });
        Schema::create('sellers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('owner_user_id')->constrained('users')->restrictOnDelete();
            $t->string('display_name');
            $t->string('seller_type')->default('author');
            $t->enum('country', ['US', 'CA']);
            $t->string('status')->default('pending');
            $t->timestampTz('approved_at')->nullable();
            $t->timestampTz('suspended_at')->nullable();
            $t->timestampsTz();
        });
        Schema::create('seller_members', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->foreignId('user_id')->constrained()->restrictOnDelete();
            $t->string('role')->default('owner');
            $t->unique(['seller_id', 'user_id']);
            $t->timestampsTz();
        });
        Schema::create('seller_applications', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->string('review_status')->default('pending');
            $t->text('rights_declaration');
            $t->text('feedback')->nullable();
            $t->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->timestampTz('submitted_at');
            $t->timestampsTz();
        });
        Schema::create('seller_verifications', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained();
            $t->string('type');
            $t->string('provider_reference')->nullable();
            $t->string('status')->default('pending');
            $t->timestampsTz();
        });
        Schema::create('seller_agreements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained();
            $t->string('version');
            $t->timestampTz('accepted_at');
            $t->string('request_id');
        });
        Schema::create('seller_payment_accounts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained();
            $t->string('provider');
            $t->string('external_connected_account_id')->unique();
            $t->string('onboarding_status')->default('pending');
            $t->timestampsTz();
        });
        Schema::create('addresses', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained();
            $t->string('type')->default('shipping');
            $t->string('recipient');
            $t->enum('country', ['US', 'CA']);
            $t->string('region');
            $t->string('city');
            $t->string('postal_code');
            $t->string('line1');
            $t->string('line2')->nullable();
            $t->timestampsTz();
        });
        foreach (['authors', 'publishers'] as $table) {
            Schema::create($table, function (Blueprint $t) {
                $t->id();
                $t->string('slug')->unique();
                $t->string('name');
                $t->text('bio')->nullable();
                $t->timestampsTz();
            });
        }
        Schema::create('books', function (Blueprint $t) {
            $t->id();
            $t->string('slug')->unique();
            $t->string('title');
            $t->string('subtitle')->nullable();
            $t->text('synopsis');
            $t->string('language', 10)->default('en');
            $t->string('status')->default('draft');
            $t->foreignId('publisher_id')->nullable()->constrained()->restrictOnDelete();
            $t->date('published_on')->nullable();
            $t->string('cover_url')->nullable();
            $t->timestampsTz();
            $t->index(['status', 'id']);
        });
        Schema::create('book_contributors', function (Blueprint $t) {
            $t->id();
            $t->foreignId('book_id')->constrained();
            $t->foreignId('author_id')->constrained();
            $t->string('contributor_role')->default('author');
            $t->unsignedInteger('sort_order')->default(0);
            $t->unique(['book_id', 'author_id', 'contributor_role']);
        });
        Schema::create('categories', function (Blueprint $t) {
            $t->id();
            $t->string('slug')->unique();
            $t->string('name');
            $t->foreignId('parent_id')->nullable()->constrained('categories');
        });
        Schema::create('book_categories', function (Blueprint $t) {
            $t->foreignId('book_id')->constrained();
            $t->foreignId('category_id')->constrained();
            $t->primary(['book_id', 'category_id']);
        });
        Schema::create('seller_listings', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->foreignId('book_id')->constrained()->restrictOnDelete();
            $t->string('status')->default('draft');
            $t->timestampTz('approved_at')->nullable();
            $t->timestampsTz();
            $t->unique(['seller_id', 'book_id']);
        });
        Schema::create('editions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('book_id')->constrained()->restrictOnDelete();
            $t->enum('edition_format', ['epub', 'pdf', 'paperback', 'hardcover', 'audiobook']);
            $t->string('isbn')->nullable()->unique();
            $t->json('specifications')->nullable();
            $t->string('status')->default('draft');
            $t->timestampsTz();
        });
        Schema::create('skus', function (Blueprint $t) {
            $t->id();
            $t->foreignId('listing_id')->constrained('seller_listings')->restrictOnDelete();
            $t->foreignId('edition_id')->constrained()->restrictOnDelete();
            $t->string('sku_code')->unique();
            $t->enum('fulfillment_method', ['digital', 'pod']);
            $t->boolean('active')->default(true);
            $t->unsignedInteger('price_version')->default(0);
            $t->timestampsTz();
        });
        Schema::create('rights_grants', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_listing_id')->constrained()->restrictOnDelete();
            $t->foreignId('edition_id')->constrained()->restrictOnDelete();
            $t->enum('territory', ['US', 'CA']);
            $t->string('format_right');
            $t->date('valid_from');
            $t->date('valid_until')->nullable();
            $t->string('evidence_key');
            $t->unique(['seller_listing_id', 'edition_id', 'territory']);
            $t->timestampsTz();
        });
        Schema::create('edition_files', function (Blueprint $t) {
            $t->id();
            $t->foreignId('edition_id')->constrained()->restrictOnDelete();
            $t->string('file_role');
            $t->string('private_storage_key')->unique();
            $t->unsignedInteger('version')->default(1);
            $t->string('hash', 64);
            $t->string('mime');
            $t->unsignedBigInteger('size');
            $t->string('scanning_status')->default('pending');
            $t->timestampsTz();
        });
        Schema::create('upload_intents', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignId('seller_id')->constrained();
            $t->foreignId('edition_id')->constrained();
            $t->string('file_role');
            $t->string('storage_key')->unique();
            $t->timestampTz('expires_at');
            $t->timestampTz('completed_at')->nullable();
        });
        Schema::create('book_images', function (Blueprint $t) {
            $t->id();
            $t->foreignId('book_id')->constrained();
            $t->string('storage_key');
            $t->string('role');
            $t->unsignedInteger('sort_order')->default(0);
        });
        Schema::create('edition_prices', function (Blueprint $t) {
            $t->id();
            $t->foreignId('sku_id')->constrained()->restrictOnDelete();
            $t->enum('currency', ['USD', 'CAD']);
            $t->decimal('amount', 12, 2);
            $t->decimal('compare_at', 12, 2)->nullable();
            $t->timestampTz('effective_from');
            $t->boolean('active')->default(true);
            $t->timestampsTz();
        });
        DB::statement('CREATE UNIQUE INDEX edition_prices_active_unique ON edition_prices (sku_id, currency) WHERE active = true');
        Schema::create('price_history', function (Blueprint $t) {
            $t->id();
            $t->foreignId('sku_id')->constrained()->restrictOnDelete();
            $t->string('currency', 3);
            $t->decimal('previous_price', 12, 2)->nullable();
            $t->decimal('current_price', 12, 2);
            $t->foreignId('changed_by')->constrained('users')->restrictOnDelete();
            $t->timestampTz('changed_at');
        });
        Schema::create('book_submissions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('listing_id')->constrained('seller_listings');
            $t->string('decision')->default('pending');
            $t->foreignId('reviewer_id')->nullable()->constrained('users');
            $t->text('notes')->nullable();
            $t->timestampTz('submitted_at');
            $t->timestampsTz();
        });
        Schema::create('carts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained();
            $t->enum('currency', ['USD', 'CAD']);
            $t->timestampsTz();
            $t->unique(['user_id', 'currency']);
        });
        Schema::create('cart_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('cart_id')->constrained();
            $t->foreignId('sku_id')->constrained();
            $t->unsignedInteger('quantity');
            $t->unique(['cart_id', 'sku_id']);
            $t->timestampsTz();
        });
        Schema::create('wishlists', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->unique()->constrained();
            $t->timestampsTz();
        });
        Schema::create('wishlist_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('wishlist_id')->constrained();
            $t->foreignId('book_id')->constrained();
            $t->unique(['wishlist_id', 'book_id']);
        });
        Schema::create('checkout_sessions', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignId('user_id')->constrained();
            $t->string('provider_reference')->nullable()->unique();
            $t->json('totals_snapshot');
            $t->enum('currency', ['USD', 'CAD']);
            $t->string('status')->default('pending');
            $t->string('idempotency_key');
            $t->string('request_hash', 64);
            $t->timestampsTz();
            $t->unique(['user_id', 'idempotency_key']);
        });
        Schema::create('orders', function (Blueprint $t) {
            $t->id();
            $t->string('order_number')->unique();
            $t->uuid('checkout_session_id')->unique();
            $t->foreign('checkout_session_id')->references('id')->on('checkout_sessions')->restrictOnDelete();
            $t->foreignId('customer_id')->constrained('users')->restrictOnDelete();
            $t->enum('currency', ['USD', 'CAD']);
            foreach (['subtotal', 'taxes', 'shipping', 'discounts', 'total'] as $field) {
                $t->decimal($field, 12, 2);
            }
            $t->string('status')->default('pending');
            $t->string('payment_status')->default('pending');
            $t->timestampsTz();
        });
        Schema::create('order_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->foreignId('sku_id')->constrained()->restrictOnDelete();
            $t->foreignId('edition_id')->constrained()->restrictOnDelete();
            $t->json('snapshot');
            $t->unsignedInteger('quantity');
            foreach (['unit_price', 'taxes', 'discounts', 'item_total', 'refunded_amount'] as $field) {
                $t->decimal($field, 12, 2)->default(0);
            }
            $t->string('fulfillment_status')->default('pending');
            $t->timestampsTz();
        });
        Schema::create('order_addresses', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->string('type');
            $t->json('snapshot');
            $t->unique(['order_id', 'type']);
        });
        Schema::create('order_status_history', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->string('old_status')->nullable();
            $t->string('new_status');
            $t->foreignId('actor_id')->nullable()->constrained('users');
            $t->timestampTz('created_at');
        });
        Schema::create('payments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->string('provider');
            $t->string('payment_external_id')->unique();
            $t->decimal('amount', 12, 2);
            $t->string('currency', 3);
            $t->string('status');
            $t->timestampsTz();
        });
        Schema::create('payment_events', function (Blueprint $t) {
            $t->id();
            $t->string('provider');
            $t->string('event_id');
            $t->string('event_type');
            $t->boolean('signature_verification');
            $t->timestampTz('processed_at')->nullable();
            $t->unique(['provider', 'event_id']);
        });
        Schema::create('refunds', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->foreignId('payment_id')->constrained()->restrictOnDelete();
            $t->text('reason');
            $t->decimal('amount', 12, 2);
            $t->string('currency', 3);
            $t->string('status')->default('requested');
            $t->string('idempotency_key')->unique();
            $t->string('provider_reference')->nullable()->unique();
            $t->timestampsTz();
        });
        Schema::create('refund_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('refund_id')->constrained()->restrictOnDelete();
            $t->foreignId('order_item_id')->constrained()->restrictOnDelete();
            $t->decimal('amount', 12, 2);
            $t->unique(['refund_id', 'order_item_id']);
        });
        Schema::create('commission_rules', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->nullable()->constrained();
            $t->string('format')->nullable();
            $t->string('basis')->default('item_subtotal');
            $t->unsignedInteger('rate_bps');
            $t->timestampTz('effective_from');
            $t->timestampsTz();
        });
        Schema::create('ledger_accounts', function (Blueprint $t) {
            $t->id();
            $t->string('account_key')->unique();
            $t->string('type');
            $t->foreignId('seller_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('currency', 3);
        });
        Schema::create('ledger_transactions', function (Blueprint $t) {
            $t->id();
            $t->string('reference')->unique();
            $t->foreignId('reversal_of')->nullable()->constrained('ledger_transactions')->restrictOnDelete();
            $t->timestampTz('event_at');
        });
        Schema::create('ledger_entries', function (Blueprint $t) {
            $t->id();
            $t->foreignId('transaction_id')->constrained('ledger_transactions')->restrictOnDelete();
            $t->foreignId('account_id')->constrained('ledger_accounts')->restrictOnDelete();
            $t->decimal('debit', 12, 2);
            $t->decimal('credit', 12, 2);
            $t->string('currency', 3);
        });
        Schema::create('seller_balances', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->string('currency', 3);
            foreach (['pending', 'available', 'held'] as $f) {
                $t->decimal($f, 12, 2)->default(0);
            } $t->unique(['seller_id', 'currency']);
            $t->timestampsTz();
        });
        Schema::create('payouts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('seller_id')->constrained()->restrictOnDelete();
            $t->string('provider_reference')->nullable()->unique();
            $t->decimal('amount', 12, 2);
            $t->string('currency', 3);
            $t->string('status');
            $t->string('idempotency_key')->unique();
            $t->timestampsTz();
        });
        Schema::create('payout_adjustments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('payout_id')->constrained()->restrictOnDelete();
            $t->decimal('amount', 12, 2);
            $t->text('reason');
            $t->timestampsTz();
        });
        Schema::create('reconciliations', function (Blueprint $t) {
            $t->id();
            $t->string('provider');
            $t->date('period');
            $t->decimal('variance', 12, 2);
            $t->string('currency', 3);
            $t->string('status');
            $t->text('notes')->nullable();
            $t->timestampsTz();
            $t->unique(['provider', 'period', 'currency']);
        });
        Schema::create('digital_entitlements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('customer_id')->constrained('users')->restrictOnDelete();
            $t->foreignId('order_item_id')->unique()->constrained()->restrictOnDelete();
            $t->foreignId('edition_id')->constrained()->restrictOnDelete();
            $t->string('status')->default('active');
            $t->timestampTz('granted_at');
            $t->timestampTz('revoked_at')->nullable();
        });
        Schema::create('download_events', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->foreignId('entitlement_id')->constrained('digital_entitlements')->restrictOnDelete();
            $t->foreignId('file_id')->constrained('edition_files')->restrictOnDelete();
            $t->timestampTz('performed_at');
            $t->timestampTz('expires_at');
            $t->timestampTz('consumed_at')->nullable();
            $t->string('result');
        });
        Schema::create('pod_providers', function (Blueprint $t) {
            $t->id();
            $t->string('name')->unique();
            $t->string('configuration_reference');
            $t->boolean('enabled')->default(false);
        });
        Schema::create('pod_products', function (Blueprint $t) {
            $t->id();
            $t->foreignId('sku_id')->unique()->constrained();
            $t->foreignId('provider_id')->constrained('pod_providers');
            $t->string('external_product_id');
            $t->string('print_specs_version');
            $t->string('validation_status');
        });
        Schema::create('pod_orders', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_item_id')->unique()->constrained()->restrictOnDelete();
            $t->foreignId('provider_id')->nullable()->constrained('pod_providers');
            $t->string('external_id')->nullable()->unique();
            $t->string('idempotency_key')->unique();
            $t->string('status')->default('blocked');
            $t->text('exception')->nullable();
            $t->timestampsTz();
        });
        Schema::create('pod_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('pod_order_id')->constrained();
            $t->string('event_id')->unique();
            $t->string('status');
            $t->timestampTz('received_at');
        });
        Schema::create('shipments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_item_id')->constrained();
            $t->string('tracking');
            $t->string('carrier');
            $t->string('status');
            $t->timestampsTz();
        });
        Schema::create('shipment_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('shipment_id')->constrained();
            $t->string('status');
            $t->timestampTz('occurred_at');
        });
        Schema::create('cms_pages', function (Blueprint $t) {
            $t->id();
            $t->string('slug')->unique();
            $t->string('title');
            $t->text('content');
            $t->string('status')->default('draft');
            $t->timestampsTz();
        });
        Schema::create('banners', function (Blueprint $t) {
            $t->id();
            $t->string('title');
            $t->string('image_url');
            $t->string('href');
            $t->timestampTz('starts_at');
            $t->timestampTz('ends_at')->nullable();
            $t->string('status');
        });
        Schema::create('featured_collections', function (Blueprint $t) {
            $t->id();
            $t->string('slug')->unique();
            $t->string('title');
            $t->text('description')->nullable();
            $t->boolean('published')->default(false);
            $t->timestampsTz();
        });
        Schema::create('collection_books', function (Blueprint $t) {
            $t->foreignId('collection_id')->constrained('featured_collections');
            $t->foreignId('book_id')->constrained();
            $t->unsignedInteger('sort_order')->default(0);
            $t->primary(['collection_id', 'book_id']);
        });
        Schema::create('coupons', function (Blueprint $t) {
            $t->id();
            $t->string('code')->unique();
            $t->string('currency', 3);
            $t->decimal('amount', 12, 2);
            $t->unsignedInteger('max_redemptions');
            $t->unsignedInteger('redeemed')->default(0);
            $t->timestampTz('expires_at');
            $t->boolean('active')->default(true);
            $t->timestampsTz();
        });
        Schema::create('coupon_redemptions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('coupon_id')->constrained()->restrictOnDelete();
            $t->foreignId('order_id')->unique()->constrained()->restrictOnDelete();
            $t->foreignId('user_id')->constrained();
            $t->unique(['coupon_id', 'user_id']);
        });
        Schema::create('reviews', function (Blueprint $t) {
            $t->id();
            $t->foreignId('book_id')->constrained();
            $t->foreignId('customer_id')->constrained('users');
            $t->unsignedTinyInteger('stars');
            $t->text('review');
            $t->string('moderation_status')->default('pending');
            $t->unique(['book_id', 'customer_id']);
            $t->timestampsTz();
        });
        Schema::create('notifications', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->string('type');
            $t->morphs('notifiable');
            $t->text('data');
            $t->timestampTz('read_at')->nullable();
            $t->timestampsTz();
        });
        Schema::create('support_tickets', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained();
            $t->foreignId('assigned_to')->nullable()->constrained('users');
            $t->string('subject');
            $t->string('status')->default('open');
            $t->timestampsTz();
        });
        Schema::create('support_messages', function (Blueprint $t) {
            $t->id();
            $t->foreignId('ticket_id')->constrained('support_tickets');
            $t->foreignId('user_id')->constrained();
            $t->text('body');
            $t->timestampsTz();
        });
        Schema::create('audit_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $t->string('action');
            $t->string('target');
            $t->json('metadata');
            $t->string('request_id');
            $t->timestampTz('created_at');
        });
        // PostgreSQL enforces the accounting boundary even for direct SQL writers.
        if (DB::getDriverName() === 'pgsql') {
            foreach (['edition_prices.amount', 'price_history.current_price', 'order_items.unit_price', 'order_items.item_total', 'orders.total', 'payments.amount', 'refunds.amount', 'payouts.amount', 'coupons.amount'] as $field) {
                [$table,$column] = explode('.', $field);
                DB::statement("ALTER TABLE $table ADD CHECK ($column >= 0)");
            }
            DB::statement('ALTER TABLE ledger_entries ADD CHECK (debit >= 0 AND credit >= 0 AND ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)))');
            DB::statement("ALTER TABLE ledger_accounts ADD CHECK (currency IN ('USD','CAD'))");
            DB::statement("ALTER TABLE ledger_accounts ADD CHECK ((type = 'seller_payable' AND seller_id IS NOT NULL) OR (type <> 'seller_payable' AND seller_id IS NULL))");
            DB::unprepared("CREATE OR REPLACE FUNCTION immutable_finance() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'immutable financial history'; END; $$ LANGUAGE plpgsql;");
            foreach (['ledger_transactions', 'ledger_entries', 'audit_events', 'price_history', 'order_addresses'] as $table) {
                DB::statement("CREATE TRIGGER immutable_$table BEFORE UPDATE OR DELETE ON $table FOR EACH ROW EXECUTE FUNCTION immutable_finance()");
            }
            DB::unprepared(<<<'SQL'
CREATE OR REPLACE FUNCTION verify_ledger_balance() RETURNS trigger AS $$
DECLARE balance numeric; currency_count integer;
BEGIN
SELECT COALESCE(SUM(debit-credit),0), COUNT(DISTINCT currency) INTO balance,currency_count FROM ledger_entries WHERE transaction_id=NEW.transaction_id;
IF balance <> 0 OR currency_count <> 1 THEN RAISE EXCEPTION 'unbalanced ledger transaction'; END IF;
IF EXISTS(SELECT 1 FROM ledger_entries e JOIN ledger_accounts a ON a.id=e.account_id WHERE e.transaction_id=NEW.transaction_id AND e.currency<>a.currency) THEN RAISE EXCEPTION 'ledger currency mismatch'; END IF;
RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER ledger_balance AFTER INSERT ON ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION verify_ledger_balance();
SQL);
        }
    }

    public function down(): void
    {
        $tables = ['audit_events', 'support_messages', 'support_tickets', 'notifications', 'reviews', 'coupon_redemptions', 'coupons', 'collection_books', 'featured_collections', 'banners', 'cms_pages', 'shipment_events', 'shipments', 'pod_events', 'pod_orders', 'pod_products', 'pod_providers', 'download_events', 'digital_entitlements', 'reconciliations', 'payout_adjustments', 'payouts', 'seller_balances', 'ledger_entries', 'ledger_transactions', 'ledger_accounts', 'commission_rules', 'refund_items', 'refunds', 'payment_events', 'payments', 'order_status_history', 'order_addresses', 'order_items', 'orders', 'checkout_sessions', 'wishlist_items', 'wishlists', 'cart_items', 'carts', 'book_submissions', 'price_history', 'edition_prices', 'book_images', 'upload_intents', 'edition_files', 'rights_grants', 'skus', 'editions', 'seller_listings', 'book_categories', 'categories', 'book_contributors', 'books', 'publishers', 'authors', 'addresses', 'seller_payment_accounts', 'seller_agreements', 'seller_verifications', 'seller_applications', 'seller_members', 'sellers'];
        foreach ($tables as $table) {
            Schema::dropIfExists($table);
        }
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP FUNCTION IF EXISTS verify_ledger_balance()');
            DB::statement('DROP FUNCTION IF EXISTS immutable_finance()');
        }
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['status', 'two_factor_secret', 'two_factor_confirmed_at']));
    }
};
