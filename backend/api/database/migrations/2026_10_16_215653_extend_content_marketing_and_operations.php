<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cms_pages', function (Blueprint $t) {
            $t->unsignedInteger('version')->default(1);
            $t->unsignedBigInteger('published_revision_id')->nullable();
        });
        Schema::create('content_revisions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('page_id')->constrained('cms_pages');
            $t->unsignedInteger('version');
            $t->string('title');
            $t->text('content');
            $t->string('meta_title', 160)->nullable();
            $t->string('meta_description', 320)->nullable();
            $t->string('state')->default('draft');
            $t->timestampTz('starts_at')->nullable();
            $t->timestampTz('ends_at')->nullable();
            $t->foreignId('created_by')->constrained('users');
            $t->foreignId('published_by')->nullable()->constrained('users');
            $t->timestampTz('published_at')->nullable();
            $t->timestampsTz();
            $t->unique(['page_id', 'version']);
            $t->index(['page_id', 'state', 'starts_at']);
        });
        Schema::table('cms_pages', fn (Blueprint $t) => $t->foreign('published_revision_id')->references('id')->on('content_revisions'));
        Schema::table('banners', fn (Blueprint $t) => $t->unsignedInteger('version')->default(1));
        Schema::table('featured_collections', fn (Blueprint $t) => $t->unsignedInteger('version')->default(1));
        Schema::create('marketing_campaigns', function (Blueprint $t) {
            $t->id();
            $t->string('name', 160);
            $t->string('headline', 200);
            $t->text('body');
            $t->string('href', 250);
            $t->string('status')->default('draft');
            $t->string('market', 3)->default('all');
            $t->string('channel')->default('all');
            $t->string('currency', 3)->nullable();
            $t->foreignId('promotion_id')->nullable()->constrained('promotions');
            $t->timestampTz('starts_at');
            $t->timestampTz('ends_at');
            $t->unsignedInteger('sort_order')->default(0);
            $t->unsignedInteger('version')->default(1);
            $t->foreignId('created_by')->constrained('users');
            $t->foreignId('published_by')->nullable()->constrained('users');
            $t->timestampsTz();
            $t->index(['status', 'starts_at', 'ends_at']);
        });
        Schema::create('marketing_preferences', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->unique()->constrained();
            $t->boolean('opted_in')->default(false);
            $t->timestampTz('consented_at')->nullable();
            $t->timestampTz('withdrawn_at')->nullable();
            $t->string('policy_version')->default('phase8-v1');
            $t->timestampsTz();
        });
        Schema::create('operational_events', function (Blueprint $t) {
            $t->id();
            $t->string('request_id', 64)->index();
            $t->string('route', 250);
            $t->string('method', 10);
            $t->unsignedSmallInteger('status_code');
            $t->unsignedInteger('duration_ms');
            $t->timestampTz('created_at')->index();
        });
        if (DB::getDriverName() === 'pgsql') {
            DB::unprepared("CREATE OR REPLACE FUNCTION protect_content_revision() RETURNS trigger AS \$\$ BEGIN IF OLD.state='approved' THEN RAISE EXCEPTION 'Published revisions are immutable'; END IF; RETURN NEW; END; \$\$ LANGUAGE plpgsql; CREATE TRIGGER content_revision_immutable BEFORE UPDATE OR DELETE ON content_revisions FOR EACH ROW EXECUTE FUNCTION protect_content_revision();");
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('operational_events');
        Schema::dropIfExists('marketing_preferences');
        Schema::dropIfExists('marketing_campaigns');
        Schema::table('cms_pages', function (Blueprint $t) {
            $t->dropForeign(['published_revision_id']);
            $t->dropColumn(['published_revision_id', 'version']);
        });
        Schema::dropIfExists('content_revisions');
        Schema::table('banners', fn (Blueprint $t) => $t->dropColumn('version'));
        Schema::table('featured_collections', fn (Blueprint $t) => $t->dropColumn('version'));
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP FUNCTION IF EXISTS protect_content_revision()');
        }
    }
};
