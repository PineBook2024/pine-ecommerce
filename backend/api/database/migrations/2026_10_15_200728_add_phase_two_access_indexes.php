<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('seller_members', fn (Blueprint $t) => $t->index('user_id', 'phase_two_members_user_index'));
        Schema::table('seller_applications', fn (Blueprint $t) => $t->index('seller_id', 'phase_two_applications_seller_index'));
        Schema::table('audit_events', fn (Blueprint $t) => $t->index(['actor_user_id', 'created_at'], 'phase_two_audit_actor_index'));
    }

    public function down(): void
    {
        Schema::table('audit_events', fn (Blueprint $t) => $t->dropIndex('phase_two_audit_actor_index'));
        Schema::table('seller_applications', fn (Blueprint $t) => $t->dropIndex('phase_two_applications_seller_index'));
        Schema::table('seller_members', fn (Blueprint $t) => $t->dropIndex('phase_two_members_user_index'));
    }
};
