<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::table('users')->selectRaw('lower(email)')->groupByRaw('lower(email)')->havingRaw('count(*) > 1')->exists()) {
            throw new RuntimeException('Resolve case-insensitive duplicate emails before migrating. No accounts were changed.');
        }
        DB::table('users')->update(['email' => DB::raw('lower(email)')]);
        DB::statement('CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email))');
        Schema::table('sellers', function (Blueprint $t) {
            $t->string('legal_entity_type')->nullable();
            $t->index('status');
        });
        Schema::table('seller_applications', function (Blueprint $t) {
            $t->foreignId('applicant_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $t->string('proposed_name')->nullable();
            $t->string('entity_type')->nullable();
            $t->string('country', 2)->nullable();
            $t->string('status')->default('pending')->index();
            $t->timestampTz('decision_at')->nullable();
            $t->foreignId('decision_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->text('rejection_reason')->nullable();
            $t->index(['status', 'submitted_at']);
            $t->unique('applicant_user_id');
        });
        Schema::table('seller_members', function (Blueprint $t) {
            $t->string('member_role')->nullable();
            $t->string('membership_status')->default('active')->index();
            $t->foreignId('added_by')->nullable()->constrained('users')->restrictOnDelete();
        });
        Schema::table('seller_verifications', fn (Blueprint $t) => $t->string('verification_type')->nullable());
        Schema::table('seller_agreements', function (Blueprint $t) {
            $t->string('agreement_version')->nullable();
            $t->foreignId('accepted_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->timestampsTz();
        });
        Schema::table('audit_events', function (Blueprint $t) {
            $t->foreignId('actor_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $t->string('target_type')->nullable();
            $t->string('target_id')->nullable();
            $t->timestampTz('updated_at')->nullable();
        });
        DB::table('sellers')->update(['legal_entity_type' => DB::raw('seller_type')]);
        DB::table('seller_members')->update(['member_role' => DB::raw('role')]);
        DB::table('seller_verifications')->update(['verification_type' => DB::raw('type')]);
        DB::table('seller_agreements')->update(['agreement_version' => DB::raw('version')]);
        foreach (DB::table('seller_applications')->get() as $a) {
            $s = DB::table('sellers')->find($a->seller_id);
            DB::table('seller_applications')->where('id', $a->id)->update(['applicant_user_id' => $s->owner_user_id, 'proposed_name' => $s->display_name, 'entity_type' => $s->seller_type, 'country' => $s->country, 'status' => $a->review_status, 'decision_by' => $a->reviewed_by, 'rejection_reason' => $a->feedback]);
        }
    }

    public function down(): void
    {
        Schema::table('audit_events', function (Blueprint $t) {
            $t->dropConstrainedForeignId('actor_user_id');
            $t->dropColumn(['target_type', 'target_id', 'updated_at']);
        });
        Schema::table('seller_agreements', function (Blueprint $t) {
            $t->dropConstrainedForeignId('accepted_by');
            $t->dropColumn(['agreement_version', 'created_at', 'updated_at']);
        });
        Schema::table('seller_verifications', fn (Blueprint $t) => $t->dropColumn('verification_type'));
        Schema::table('seller_members', function (Blueprint $t) {
            $t->dropConstrainedForeignId('added_by');
            $t->dropIndex(['membership_status']);
            $t->dropColumn(['member_role', 'membership_status']);
        });
        Schema::table('seller_applications', function (Blueprint $t) {
            $t->dropConstrainedForeignId('applicant_user_id');
            $t->dropConstrainedForeignId('decision_by');
            $t->dropIndex(['status']);
            $t->dropIndex(['status', 'submitted_at']);
            $t->dropColumn(['proposed_name', 'entity_type', 'country', 'status', 'decision_at', 'rejection_reason']);
        });
        Schema::table('sellers', function (Blueprint $t) {
            $t->dropIndex(['status']);
            $t->dropColumn('legal_entity_type');
        });
        DB::statement('DROP INDEX users_email_lower_unique');
    }
};
