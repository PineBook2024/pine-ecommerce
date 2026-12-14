<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('edition_file_versions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('edition_id')->constrained()->restrictOnDelete();
            $t->foreignId('edition_file_id')->unique()->constrained('edition_files')->restrictOnDelete();
            $t->string('file_kind');
            $t->text('storage_key');
            $t->unsignedInteger('version');
            $t->string('checksum', 64);
            $t->unsignedBigInteger('bytes');
            $t->string('mime');
            $t->string('scan_status');
            $t->timestampTz('active_at');
            $t->timestampTz('revoked_at')->nullable();
            $t->unique(['edition_id', 'file_kind', 'version']);
        });
        Schema::table('digital_entitlements', function (Blueprint $t) {
            $t->foreignId('file_version_id')->nullable()->constrained('edition_file_versions')->restrictOnDelete();
            $t->string('grant_source')->default('historical');
            $t->string('revocation_reason')->nullable();
            $t->index(['customer_id', 'status']);
        });
        Schema::table('download_events', function (Blueprint $t) {
            $t->foreignId('customer_id')->nullable()->constrained('users');
            $t->foreignId('file_version_id')->nullable()->constrained('edition_file_versions');
            $t->string('ip_hash', 64)->nullable();
            $t->string('user_agent_summary', 120)->nullable();
            $t->uuid('request_id')->nullable();
            $t->index(['customer_id', 'performed_at']);
        });
        Schema::table('pod_providers', function (Blueprint $t) {
            $t->string('code')->nullable()->unique();
            $t->json('capability_json')->nullable();
        });
        Schema::table('pod_products', function (Blueprint $t) {
            $t->dropUnique(['sku_id']);
            $t->unsignedInteger('version')->default(1);
            $t->json('specifications')->nullable();
            $t->json('validation_errors')->nullable();
            $t->string('asset_fingerprint', 64)->nullable();
            $t->timestampTz('validated_at')->nullable();
            $t->unique(['sku_id', 'provider_id', 'version']);
        });
        Schema::create('pod_quotes', function (Blueprint $t) {
            $t->id();
            $t->foreignId('provider_id')->constrained('pod_providers');
            $t->foreignId('sku_id')->constrained();
            $t->uuid('checkout_quote_reference');
            $t->foreign('checkout_quote_reference')->references('id')->on('checkout_quotes')->restrictOnDelete();
            $t->foreignId('order_item_id')->nullable()->constrained('order_items');
            $t->string('currency', 3);
            $t->decimal('print_cost', 12, 2);
            $t->decimal('shipping_cost', 12, 2);
            $t->json('tax_snapshot');
            $t->json('snapshot');
            $t->timestampTz('quote_expiry');
            $t->string('provider_quote_ref');
            $t->unique(['checkout_quote_reference', 'sku_id']);
        });
        Schema::table('pod_orders', function (Blueprint $t) {
            $t->foreignId('pod_quote_id')->nullable()->constrained('pod_quotes');
            $t->string('provider_state')->nullable();
            $t->string('request_fingerprint', 64)->nullable();
            $t->unsignedInteger('attempt_count')->default(0);
            $t->timestampTz('submitted_at')->nullable();
            $t->timestampTz('retry_after')->nullable();
            $t->text('submission_snapshot')->nullable();
            $t->boolean('cancellation_requested')->default(false);
        });
        Schema::table('pod_events', function (Blueprint $t) {
            $t->foreignId('provider_id')->nullable()->constrained('pod_providers');
            $t->string('payload_hash', 64)->nullable();
            $t->json('normalized_payload')->nullable();
            $t->string('processing_status')->default('received');
            $t->timestampTz('processed_at')->nullable();
            $t->string('error_code')->nullable();
            $t->unsignedInteger('attempts')->default(0);
            $t->index(['processing_status', 'received_at']);
        });
        Schema::create('fulfillment_exceptions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_item_id')->constrained('order_items');
            $t->foreignId('pod_order_id')->nullable()->constrained('pod_orders');
            $t->string('dedupe_key')->unique();
            $t->string('category');
            $t->string('severity')->default('warning');
            $t->string('status')->default('open');
            $t->string('next_action');
            $t->foreignId('assigned_admin_id')->nullable()->constrained('users');
            $t->text('resolution_reason')->nullable();
            $t->timestampTz('resolved_at')->nullable();
            $t->unsignedInteger('version')->default(1);
            $t->timestampsTz();
            $t->index(['status', 'category']);
        });
        Schema::table('shipments', function (Blueprint $t) {
            $t->foreignId('pod_order_id')->nullable()->unique()->constrained('pod_orders');
            $t->string('tracking_url')->nullable();
            $t->timestampTz('shipped_at')->nullable();
            $t->timestampTz('delivered_at')->nullable();
        });
        Schema::table('shipment_events', function (Blueprint $t) {
            $t->string('external_event_id')->nullable()->unique();
            $t->timestampTz('received_at')->nullable();
        });
        Schema::create('fulfillment_notifications', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained('users');
            $t->string('subject_ref');
            $t->string('notification_type');
            $t->string('channel')->default('in_app');
            $t->string('dedupe_key')->unique();
            $t->timestampTz('sent_at')->nullable();
            $t->string('delivery_status')->default('pending');
            $t->timestampsTz();
        });
        Schema::create('mock_pod_requests', function (Blueprint $t) {
            $t->string('idempotency_key')->primary();
            $t->string('external_id')->unique();
            $t->string('fingerprint', 64);
            $t->json('response');
            $t->timestampTz('created_at');
        });
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared("CREATE OR REPLACE FUNCTION protect_file_version_identity() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN IF TG_OP='DELETE' OR (NEW.edition_id,NEW.edition_file_id,NEW.file_kind,NEW.storage_key,NEW.version,NEW.checksum,NEW.bytes,NEW.mime,NEW.active_at) IS DISTINCT FROM (OLD.edition_id,OLD.edition_file_id,OLD.file_kind,OLD.storage_key,OLD.version,OLD.checksum,OLD.bytes,OLD.mime,OLD.active_at) THEN RAISE EXCEPTION 'File version identity is immutable'; END IF; RETURN NEW; END \$\$; CREATE TRIGGER file_version_identity BEFORE UPDATE OR DELETE ON edition_file_versions FOR EACH ROW EXECUTE FUNCTION protect_file_version_identity();");
        }
    }

    public function down(): void
    {
        if (DB::table('pod_products')->select('sku_id')->groupBy('sku_id')->havingRaw('COUNT(*) > 1')->exists()) {
            throw new RuntimeException('Export POD version history before downgrade.');
        }
        Schema::dropIfExists('mock_pod_requests');
        Schema::dropIfExists('fulfillment_notifications');
        Schema::table('shipment_events', fn (Blueprint $t) => $t->dropColumn(['external_event_id', 'received_at']));
        Schema::table('shipments', function (Blueprint $t) {
            $t->dropConstrainedForeignId('pod_order_id');
            $t->dropColumn(['tracking_url', 'shipped_at', 'delivered_at']);
        });
        Schema::dropIfExists('fulfillment_exceptions');
        Schema::table('pod_events', function (Blueprint $t) {
            $t->dropIndex(['processing_status', 'received_at']);
            $t->dropConstrainedForeignId('provider_id');
            $t->dropColumn(['payload_hash', 'normalized_payload', 'processing_status', 'processed_at', 'error_code', 'attempts']);
        });
        Schema::table('pod_orders', function (Blueprint $t) {
            $t->dropConstrainedForeignId('pod_quote_id');
            $t->dropColumn(['provider_state', 'request_fingerprint', 'attempt_count', 'submitted_at', 'retry_after', 'submission_snapshot', 'cancellation_requested']);
        });
        Schema::dropIfExists('pod_quotes');
        Schema::table('pod_products', function (Blueprint $t) {
            $t->dropUnique(['sku_id', 'provider_id', 'version']);
            $t->dropColumn(['version', 'specifications', 'validation_errors', 'asset_fingerprint', 'validated_at']);
            $t->unique('sku_id');
        });
        Schema::table('pod_providers', fn (Blueprint $t) => $t->dropColumn(['code', 'capability_json']));
        Schema::table('download_events', function (Blueprint $t) {
            $t->dropIndex(['customer_id', 'performed_at']);
            $t->dropConstrainedForeignId('customer_id');
            $t->dropConstrainedForeignId('file_version_id');
            $t->dropColumn(['ip_hash', 'user_agent_summary', 'request_id']);
        });
        Schema::table('digital_entitlements', function (Blueprint $t) {
            $t->dropIndex(['customer_id', 'status']);
            $t->dropConstrainedForeignId('file_version_id');
            $t->dropColumn(['grant_source', 'revocation_reason']);
        });
        Schema::dropIfExists('edition_file_versions');
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared('DROP FUNCTION IF EXISTS protect_file_version_identity()');
        }
    }
};
