<?php

namespace Tests\Feature;

use App\Jobs\ScanEditionFile;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OperationsSecurityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    public function test_support_threads_are_owner_scoped(): void
    {
        $a = User::factory()->create();
        Sanctum::actingAs($a, ['customer']);
        $id = $this->postJson('/api/v1/support', ['subject' => 'My order', 'body' => 'Please help with my order.'])->assertOk()->json('data.id');
        $this->getJson('/api/v1/support/'.$id)->assertOk()->assertJsonPath('data.messages.0.body', 'Please help with my order.');
        Sanctum::actingAs(User::factory()->create(), ['customer']);
        $this->getJson('/api/v1/support/'.$id)->assertNotFound();
        $this->postJson('/api/v1/support/'.$id, ['body' => 'Unauthorized reply'])->assertNotFound();
    }

    public function test_finance_reconciliation_calculates_variance_and_records_audit(): void
    {
        $user = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $user->assignRole('finance_admin');
        Sanctum::actingAs($user, ['mfa']);
        $this->postJson('/api/v1/admin/reconciliations', ['provider' => 'sandbox', 'period' => today()->toDateString(), 'currency' => 'CAD', 'statement_net' => '12.50'])->assertOk()->assertJsonPath('data.status', 'variance');
        $this->assertDatabaseHas('reconciliations', ['variance' => '12.50', 'currency' => 'CAD']);
        $this->assertDatabaseHas('audit_events', ['action' => 'finance.reconciled']);
        $this->postJson('/api/v1/admin/payouts', [])->assertStatus(503);
    }

    public function test_moderator_cannot_change_commission_or_read_audit(): void
    {
        $user = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $user->assignRole('moderator');
        Sanctum::actingAs($user, ['mfa']);
        $this->postJson('/api/v1/admin/commissions', ['rate_bps' => 1000, 'effective_from' => today()->toDateString()])->assertForbidden();
        $this->getJson('/api/v1/admin/audit-events')->assertForbidden();
    }

    public function test_private_upload_is_quarantined_without_scanner_and_cannot_reuse_intent(): void
    {
        Queue::fake([ScanEditionFile::class]);
        Storage::fake('local');
        config(['marketplace.scanner' => 'unavailable']);
        $user = User::factory()->create();
        $user->assignRole('seller');
        $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $user->id, 'display_name' => 'Author', 'country' => 'CA', 'status' => 'approved']);
        DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $user->id, 'role' => 'owner']);
        Sanctum::actingAs($user, ['customer']);
        $listing = $this->postJson('/api/v1/seller/books', ['title' => 'Private draft', 'author' => 'Author', 'synopsis' => 'An unpublished manuscript.'])->assertOk()->json('data.id');
        $edition = $this->postJson('/api/v1/seller/editions', ['listing_id' => $listing, 'edition_format' => 'pdf', 'version' => 1])->assertOk()->json('data.edition_id');
        $file = UploadedFile::fake()->createWithContent('rights.pdf', "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF");
        $intent = $this->postJson('/api/v1/seller/files/upload-intents', ['edition_id' => $edition, 'kind' => 'rights', 'version' => 2, 'filename' => 'rights.pdf', 'mime' => 'application/pdf', 'size_bytes' => $file->getSize(), 'hash_sha256' => hash_file('sha256', $file->getRealPath())])->assertOk()->json('data');
        $upload = $this->post('/api/v1'.$intent['upload_path'], ['file' => $file], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.scanning_status', 'pending');
        $this->post('/api/v1'.$intent['upload_path'], ['file' => $file], ['Accept' => 'application/json'])->assertConflict();
        $this->postJson('/api/v1/seller/books/'.$listing.'/rights', ['edition_id' => $edition, 'territory' => 'CA', 'valid_from' => today()->toDateString(), 'evidence_file_id' => $upload->json('data.id')])->assertUnprocessable();
        $this->assertDatabaseCount('edition_files', 1);
        $this->postJson('/api/v1/seller/files/'.$upload->json('data.id').'/complete')->assertOk();
        Queue::assertPushed(ScanEditionFile::class);
        $this->getJson('/api/v1/books')->assertJsonCount(0, 'data');
    }
}
