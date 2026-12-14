<?php

use App\Modules\Catalog\Services\RevisionService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('books', function (Blueprint $t) {
            $t->foreignId('created_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->string('publication_status')->default('draft');
        });
        Schema::table('authors', fn (Blueprint $t) => $t->string('website_url')->nullable());
        Schema::table('categories', function (Blueprint $t) {
            $t->boolean('active')->default(true);
            $t->unsignedInteger('sort_order')->default(0);
        });
        Schema::table('editions', function (Blueprint $t) {
            $t->string('edition_label')->nullable();
            $t->string('language', 10)->default('en');
            $t->date('publication_date')->nullable();
        });
        Schema::create('listing_revisions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('listing_id')->constrained('seller_listings')->restrictOnDelete();
            $t->unsignedInteger('revision_number');
            $t->jsonb('metadata_snapshot');
            $t->timestampTz('approved_at')->nullable();
            $t->timestampsTz();
            $t->unique(['listing_id', 'revision_number']);
        });
        Schema::table('seller_listings', function (Blueprint $t) {
            $t->foreignId('active_revision_id')->nullable()->constrained('listing_revisions')->restrictOnDelete();
            $t->foreignId('working_revision_id')->nullable()->constrained('listing_revisions')->restrictOnDelete();
            $t->unsignedInteger('lock_version')->default(0);
            $t->timestampTz('submitted_at')->nullable();
            $t->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->index(['seller_id', 'status']);
        });
        Schema::table('book_submissions', function (Blueprint $t) {
            $t->foreignId('revision_id')->nullable()->constrained('listing_revisions')->restrictOnDelete();
            $t->unsignedInteger('revision_number')->nullable();
            $t->foreignId('submitted_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->string('status')->default('submitted')->index();
            $t->jsonb('immutable_snapshot')->nullable();
            $t->unique(['listing_id', 'revision_number']);
        });
        Schema::table('listing_revisions', fn (Blueprint $t) => $t->foreignId('submitted_revision_id')->nullable()->constrained('book_submissions')->restrictOnDelete());
        Schema::create('moderation_reviews', function (Blueprint $t) {
            $t->id();
            $t->foreignId('submission_id')->unique()->constrained('book_submissions')->restrictOnDelete();
            $t->foreignId('reviewer_id')->constrained('users')->restrictOnDelete();
            $t->string('decision');
            $t->string('reason_code');
            $t->text('notes');
            $t->jsonb('edition_decisions')->nullable();
            $t->timestampTz('decided_at');
        });
        Schema::create('isbn_records', function (Blueprint $t) {
            $t->id();
            $t->string('isbn13', 13)->nullable()->unique();
            $t->foreignId('edition_id')->constrained()->restrictOnDelete();
            $t->string('verification_status')->default('checksum_valid');
            $t->string('source')->default('seller_declaration');
            $t->timestampsTz();
        });
        Schema::table('edition_files', function (Blueprint $t) {
            $t->foreignId('listing_id')->nullable()->constrained('seller_listings')->restrictOnDelete();
            $t->foreignId('revision_id')->nullable()->constrained('listing_revisions')->restrictOnDelete();
            $t->foreignId('uploaded_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->string('validation_status')->nullable()->index();
            $t->string('original_extension', 10)->nullable();
            $t->string('cover_derivative_key')->nullable();
            $t->string('alt_text', 250)->nullable();
        });
        Schema::table('upload_intents', function (Blueprint $t) {
            $t->foreignId('listing_id')->nullable()->constrained('seller_listings')->restrictOnDelete();
            $t->foreignId('revision_id')->nullable()->constrained('listing_revisions')->restrictOnDelete();
            $t->foreignId('uploaded_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->unsignedBigInteger('expected_size')->nullable();
            $t->string('expected_hash', 64)->nullable();
            $t->string('extension', 10)->nullable();
            $t->string('mime')->nullable();
            $t->string('alt_text', 250)->nullable();
        });
        Schema::table('rights_grants', function (Blueprint $t) {
            $t->string('status')->default('accepted');
            $t->string('declaration_version')->default('legacy-import');
            $t->string('right_type')->default('distribution');
        });
        Schema::table('book_images', function (Blueprint $t) {
            $t->foreignId('listing_id')->nullable()->constrained('seller_listings')->restrictOnDelete();
            $t->string('alt_text', 250)->nullable();
            $t->string('status')->default('draft');
        });
        Schema::create('catalog_audit_events', function (Blueprint $t) {
            $t->id();
            $t->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $t->foreignId('seller_id')->nullable()->constrained()->restrictOnDelete();
            $t->foreignId('listing_id')->nullable()->constrained('seller_listings')->restrictOnDelete();
            $t->string('action');
            $t->jsonb('before_json');
            $t->jsonb('after_json');
            $t->string('request_id');
            $t->timestampTz('created_at');
            $t->index(['listing_id', 'created_at']);
        });
        DB::table('books')->where('status', 'published')->update(['publication_status' => 'active']);
        foreach (DB::table('seller_listings')->where('status', 'approved')->get() as $listing) {
            $snapshot = app(RevisionService::class)->legacySnapshot($listing);
            $id = DB::table('listing_revisions')->insertGetId(['listing_id' => $listing->id, 'revision_number' => 1, 'metadata_snapshot' => json_encode($snapshot), 'approved_at' => $listing->approved_at ?? now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('seller_listings')->where('id', $listing->id)->update(['active_revision_id' => $id, 'working_revision_id' => $id]);
        }
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared("CREATE OR REPLACE FUNCTION protect_catalog_submission() RETURNS trigger AS $$ BEGIN IF NEW.immutable_snapshot IS DISTINCT FROM OLD.immutable_snapshot OR NEW.revision_id IS DISTINCT FROM OLD.revision_id OR NEW.revision_number IS DISTINCT FROM OLD.revision_number THEN RAISE EXCEPTION 'immutable catalog submission'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql; CREATE TRIGGER immutable_catalog_submission BEFORE UPDATE ON book_submissions FOR EACH ROW EXECUTE FUNCTION protect_catalog_submission();");
            foreach (['catalog_audit_events', 'moderation_reviews'] as $table) {
                DB::statement("CREATE TRIGGER immutable_catalog_history BEFORE UPDATE OR DELETE ON $table FOR EACH ROW EXECUTE FUNCTION immutable_finance()");
            }
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP TRIGGER IF EXISTS immutable_catalog_submission ON book_submissions');
            DB::statement('DROP FUNCTION IF EXISTS protect_catalog_submission()');
        }
        Schema::dropIfExists('catalog_audit_events');
        Schema::dropIfExists('moderation_reviews');
        Schema::dropIfExists('isbn_records');
        Schema::table('book_images', function (Blueprint $t) {
            $t->dropConstrainedForeignId('listing_id');
            $t->dropColumn(['alt_text', 'status']);
        });
        Schema::table('rights_grants', fn (Blueprint $t) => $t->dropColumn(['status', 'declaration_version', 'right_type']));
        foreach (['upload_intents', 'edition_files'] as $table) {
            Schema::table($table, function (Blueprint $t) {
                $t->dropConstrainedForeignId('listing_id');
                $t->dropConstrainedForeignId('revision_id');
                $t->dropConstrainedForeignId('uploaded_by');
            });
        }
        Schema::table('upload_intents', fn (Blueprint $t) => $t->dropColumn(['expected_size', 'expected_hash', 'extension', 'mime', 'alt_text']));
        Schema::table('edition_files', function (Blueprint $t) {
            $t->dropIndex(['validation_status']);
            $t->dropColumn(['validation_status', 'original_extension', 'alt_text', 'cover_derivative_key']);
        });
        Schema::table('listing_revisions', fn (Blueprint $t) => $t->dropConstrainedForeignId('submitted_revision_id'));
        Schema::table('book_submissions', function (Blueprint $t) {
            $t->dropConstrainedForeignId('revision_id');
            $t->dropConstrainedForeignId('submitted_by');
            $t->dropUnique(['listing_id', 'revision_number']);
            $t->dropIndex(['status']);
            $t->dropColumn(['revision_number', 'status', 'immutable_snapshot']);
        });
        Schema::table('seller_listings', function (Blueprint $t) {
            $t->dropConstrainedForeignId('active_revision_id');
            $t->dropConstrainedForeignId('working_revision_id');
            $t->dropConstrainedForeignId('reviewed_by');
            $t->dropIndex(['seller_id', 'status']);
            $t->dropColumn(['lock_version', 'submitted_at']);
        });
        Schema::dropIfExists('listing_revisions');
        Schema::table('editions', fn (Blueprint $t) => $t->dropColumn(['edition_label', 'language', 'publication_date']));
        Schema::table('categories', fn (Blueprint $t) => $t->dropColumn(['active', 'sort_order']));
        Schema::table('authors', fn (Blueprint $t) => $t->dropColumn('website_url'));
        Schema::table('books', function (Blueprint $t) {
            $t->dropConstrainedForeignId('created_by');
            $t->dropColumn('publication_status');
        });
    }
};
