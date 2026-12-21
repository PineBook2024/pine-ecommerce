<?php

namespace Tests\Feature;

use App\Jobs\ScanEditionFile;
use App\Jobs\SyncBookSearch;
use App\Models\User;
use App\Modules\DigitalDelivery\Services\MalwareScanner;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CatalogWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private int $sellerId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Storage::fake('local');
        Queue::fake();
        [$this->owner, $this->sellerId] = $this->seller();
    }

    private function seller(string $status = 'approved'): array
    {
        $user = User::factory()->create();
        $user->assignRole('customer');
        $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $user->id, 'display_name' => 'Test Press', 'country' => 'US', 'status' => $status]);
        DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $user->id, 'role' => 'owner', 'member_role' => 'owner', 'membership_status' => 'active']);
        Sanctum::actingAs($user, ['customer']);

        return [$user, $seller];
    }

    private function staff(): User
    {
        $user = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $user->assignRole('catalog_moderator');
        Sanctum::actingAs($user, ['mfa']);

        return $user;
    }

    private function create(): int
    {
        return $this->postJson('/api/v1/seller/books', ['title' => 'Original title', 'author' => 'Independent Author', 'synopsis' => 'An independently published title.', 'language' => 'en'])->assertOk()->json('data.id');
    }

    private function version(int $id): int
    {
        return $this->getJson('/api/v1/seller/books/'.$id)->assertOk()->json('data.version');
    }

    private function edition(int $listing, string $format = 'pdf', array $extra = []): int
    {
        return $this->postJson('/api/v1/seller/books/'.$listing.'/editions', ['version' => $this->version($listing), 'format' => $format, ...$extra])->assertOk()->json('data.edition_id');
    }

    private function upload(int $listing, int $edition, string $kind, ?UploadedFile $file = null, string $verdict = 'clean', ?int $replaceId = null): int
    {
        $file ??= in_array($kind, ['cover', 'gallery'], true) ? UploadedFile::fake()->image('cover.jpg', 600, 900) : UploadedFile::fake()->createWithContent('master.pdf', "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF");
        $intent = $this->postJson('/api/v1/seller/files/upload-intents', ['replace_file_id' => $replaceId, 'edition_id' => $edition, 'kind' => $kind, 'filename' => $file->getClientOriginalName(), 'mime' => $file->getMimeType(), 'size_bytes' => $file->getSize(), 'hash_sha256' => hash_file('sha256', $file->getRealPath()), 'alt_text' => in_array($kind, ['cover', 'gallery'], true) ? 'Illustrated cover for the book' : null, 'version' => $this->version($listing)])->assertOk()->json('data');
        $response = $this->post('/api/v1'.$intent['upload_path'], ['file' => $file, 'replace_file_id' => $replaceId], ['Accept' => 'application/json'])->assertOk();
        $id = $response->json('data.id');
        $this->assertStringNotContainsString('private_storage_key', $response->getContent());
        $this->mock(MalwareScanner::class)->shouldReceive('scan')->andReturn($verdict);
        $this->postJson('/api/v1/seller/files/'.$id.'/complete')->assertOk();
        (new ScanEditionFile($id))->handle();

        return $id;
    }

    private function prepared(): array
    {
        $id = $this->create();
        $edition = $this->edition($id);
        $cover = $this->upload($id, $edition, 'cover');
        $master = $this->upload($id, $edition, 'master');
        $this->postJson('/api/v1/seller/books/'.$id.'/rights', ['version' => $this->version($id), 'edition_id' => $edition, 'territory' => 'US', 'valid_from' => today()->toDateString(), 'valid_until' => today()->addDays(7)->toDateString(), 'declaration_version' => 'catalog-v1', 'attested' => true])->assertOk();
        $slug = $this->getJson('/api/v1/seller/books/'.$id)->json('data.book.slug');

        return compact('id', 'edition', 'cover', 'master', 'slug');
    }

    private function submit(int $id): int
    {
        return $this->postJson('/api/v1/seller/books/'.$id.'/submit', ['version' => $this->version($id)])->assertOk()->json('data.id');
    }

    private function approve(int $submission): void
    {
        $this->postJson('/api/v1/admin/book-submissions/'.$submission.'/approve', ['reason_code' => 'review_complete', 'notes' => 'Files and declarations reviewed.'])->assertOk();
    }

    public function test_unapproved_and_cross_seller_access_is_denied(): void
    {
        $id = $this->create();
        $this->seller();
        $this->getJson('/api/v1/seller/books/'.$id)->assertNotFound();
        $this->patchJson('/api/v1/seller/books/'.$id, ['version' => 1, 'title' => 'Stolen'])->assertNotFound();
        DB::table('sellers')->where('id', $this->sellerId)->update(['status' => 'pending']);
        Sanctum::actingAs($this->owner);
        $this->postJson('/api/v1/seller/books', ['title' => 'No'])->assertForbidden();
        $this->assertDatabaseCount('books', 1);
    }

    public function test_incomplete_submission_has_structured_issues_and_no_public_visibility(): void
    {
        $id = $this->create();
        $this->postJson('/api/v1/seller/books/'.$id.'/submit', ['version' => $this->version($id)])->assertUnprocessable()->assertJsonStructure(['error' => ['fields' => ['cover', 'editions']]]);
        $slug = $this->getJson('/api/v1/seller/books/'.$id)->json('data.book.slug');
        $this->getJson('/api/v1/books/'.$slug)->assertNotFound();
        $this->getJson('/api/v1/books')->assertJsonCount(0, 'data');
    }

    public function test_approved_revision_stays_public_during_edits_and_retry_is_idempotent(): void
    {
        $book = $this->prepared();
        $submission = $this->submit($book['id']);
        $this->patchJson('/api/v1/seller/books/'.$book['id'], ['version' => $this->version($book['id']), 'title' => 'During review'])->assertConflict();
        $this->staff();
        $this->getJson('/api/v1/admin/book-submissions?format=pdf')->assertOk()->assertJsonPath('meta.total', 1);
        $this->approve($submission);
        $this->approve($submission);
        $this->assertDatabaseCount('moderation_reviews', 1);
        Queue::assertPushed(SyncBookSearch::class, 1);
        $public = $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonPath('data.title', 'Original title');
        $this->assertStringNotContainsString('private_storage_key', $public->getContent());
        $this->assertStringNotContainsString('file_ids', $public->getContent());
        $this->assertStringNotContainsString('created_by', $public->getContent());
        $this->get('/api/v1/books/'.DB::table('seller_listings')->find($book['id'])->book_id.'/cover')->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        Sanctum::actingAs($this->owner);
        $version = $this->version($book['id']);
        $this->patchJson('/api/v1/seller/books/'.$book['id'], ['version' => $version, 'title' => 'Unapproved new title'])->assertOk();
        $this->patchJson('/api/v1/seller/books/'.$book['id'], ['version' => $version, 'title' => 'Stale title'])->assertConflict();
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonPath('data.title', 'Original title');
        $next = $this->submit($book['id']);
        $this->staff();
        $this->approve($next);
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonPath('data.title', 'Unapproved new title');
    }

    public function test_changes_requested_and_rejection_history_allow_new_revision(): void
    {
        $book = $this->prepared();
        $first = $this->submit($book['id']);
        $this->staff();
        $this->postJson('/api/v1/admin/book-submissions/'.$first.'/request-changes', ['reason_code' => 'metadata', 'notes' => 'Please clarify the contributor attribution.'])->assertOk();
        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/seller/books/'.$book['id'].'/reviews')->assertJsonPath('data.0.decision', 'changes_requested');
        $this->patchJson('/api/v1/seller/books/'.$book['id'], ['version' => $this->version($book['id']), 'author' => 'Correct Author'])->assertOk();
        $second = $this->submit($book['id']);
        $this->assertNotSame($first, $second);
        $this->assertDatabaseHas('book_submissions', ['id' => $second, 'revision_number' => 2]);
        $this->staff();
        $this->postJson('/api/v1/admin/book-submissions/'.$second.'/reject', ['reason_code' => 'rights', 'notes' => 'Declaration requires additional review.'])->assertOk();
        $this->approveConflict($second);
        $this->getJson('/api/v1/books/'.$book['slug'])->assertNotFound();
    }

    private function approveConflict(int $id): void
    {
        $this->postJson('/api/v1/admin/book-submissions/'.$id.'/approve', ['reason_code' => 'review', 'notes' => 'Trying an incompatible decision.'])->assertConflict();
    }

    public function test_territory_expiry_suspension_and_permission_boundaries(): void
    {
        $book = $this->prepared();
        $submission = $this->submit($book['id']);
        $this->owner->assignRole('catalog_moderator');
        $this->owner->forceFill(['two_factor_confirmed_at' => now()])->save();
        Sanctum::actingAs($this->owner, ['mfa']);
        $this->postJson('/api/v1/admin/book-submissions/'.$submission.'/approve', ['reason_code' => 'review', 'notes' => 'Cannot review own organization.'])->assertForbidden();
        $this->staff();
        $this->approve($submission);
        $this->getJson('/api/v1/books/'.$book['slug'].'?territory=CA')->assertNotFound();
        $this->getJson('/api/v1/books/'.$book['slug'].'/editions?territory=US')->assertOk()->assertJsonCount(1, 'data');
        $this->travel(8)->days();
        $this->getJson('/api/v1/books/'.$book['slug'])->assertNotFound();
        $this->travelBack();
        $this->postJson('/api/v1/admin/listings/'.$book['id'].'/suspend', ['reason' => 'Rights complaint under review.'])->assertOk();
        $this->getJson('/api/v1/books/'.$book['slug'])->assertNotFound();
        $this->getJson('/api/v1/books')->assertJsonCount(0, 'data');
        $this->assertDatabaseHas('catalog_audit_events', ['action' => 'catalog.suspended']);
    }

    public function test_isbn_checksum_and_cross_edition_conflict(): void
    {
        $id = $this->create();
        $this->postJson('/api/v1/seller/books/'.$id.'/editions', ['version' => $this->version($id), 'format' => 'pdf', 'isbn' => '9780306406158'])->assertUnprocessable();
        $this->edition($id, 'pdf', ['isbn' => '9780306406157']);
        $this->postJson('/api/v1/seller/books/'.$id.'/editions', ['version' => $this->version($id), 'format' => 'epub', 'isbn' => '0-306-40615-2'])->assertConflict();
        $this->assertDatabaseCount('isbn_records', 1);
    }

    public function test_malware_and_unavailable_scanner_cannot_make_files_eligible(): void
    {
        $id = $this->create();
        $edition = $this->edition($id);
        $file = $this->upload($id, $edition, 'master', verdict: 'infected');
        $this->assertDatabaseHas('edition_files', ['id' => $file, 'validation_status' => 'rejected']);
        $this->getJson('/api/v1/seller/books/'.$id.'/validation')->assertJsonPath('data.valid', false);
        $this->app->forgetInstance(MalwareScanner::class);
        config(['marketplace.scanner' => 'unavailable']);
        $record = DB::table('edition_files')->find($file);
        try {
            app(MalwareScanner::class)->scan($record->private_storage_key, $record->hash);
            $this->fail('Scanner outage must fail closed.');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString('quarantined', $e->getMessage());
        }
    }

    public function test_invalid_upload_metadata_and_cross_tenant_intent_are_rejected(): void
    {
        $id = $this->create();
        $edition = $this->edition($id);
        $input = ['version' => $this->version($id), 'edition_id' => $edition, 'kind' => 'master', 'filename' => 'malicious.svg', 'mime' => 'image/svg+xml', 'size_bytes' => 10, 'hash_sha256' => str_repeat('a', 64)];
        $this->postJson('/api/v1/seller/files/upload-intents', $input)->assertUnprocessable();
        $input['filename'] = 'book.pdf';
        $input['mime'] = 'application/pdf';
        $input['size_bytes'] = 104857601;
        $this->postJson('/api/v1/seller/files/upload-intents', $input)->assertUnprocessable();
        $this->seller();
        $input['size_bytes'] = 10;
        $this->postJson('/api/v1/seller/files/upload-intents', $input)->assertNotFound();
    }

    public function test_print_readiness_does_not_require_prices_or_pod_provider(): void
    {
        $id = $this->create();
        $edition = $this->edition($id, 'paperback');
        $this->getJson('/api/v1/seller/books/'.$id.'/validation')->assertJsonPath('data.valid', false);
        $this->patchJson('/api/v1/seller/editions/'.$edition, ['version' => $this->version($id), 'format_metadata' => ['trim_width_mm' => 152, 'trim_height_mm' => 229, 'page_count' => 240, 'binding' => 'perfect_bound']])->assertOk();
        $this->upload($id, $edition, 'cover');
        $this->upload($id, $edition, 'print');
        $this->upload($id, $edition, 'print_cover');
        $this->postJson('/api/v1/seller/books/'.$id.'/rights', ['version' => $this->version($id), 'edition_id' => $edition, 'territory' => 'CA', 'valid_from' => today()->toDateString(), 'declaration_version' => 'catalog-v1', 'attested' => true])->assertOk();
        $this->getJson('/api/v1/seller/books/'.$id.'/validation')->assertJsonPath('data.valid', true);
        $submission = $this->submit($id);
        $this->staff();
        $this->approve($submission);
        $this->assertDatabaseCount('pod_products', 0);
        $this->assertDatabaseCount('edition_prices', 0);
        $slug = DB::table('books')->where('id', DB::table('seller_listings')->find($id)->book_id)->value('slug');
        $this->getJson('/api/v1/books/'.$slug.'?territory=CA')->assertOk()->assertJsonPath('data.editions.0.edition_format', 'paperback')->assertJsonPath('data.editions.0.amount', null);
        $this->getJson('/api/v1/books/'.$slug.'?territory=US')->assertNotFound();
    }

    public function test_downloadable_audio_and_epub_have_independent_format_checks(): void
    {
        $id = $this->create();
        $audio = $this->edition($id, 'audiobook', ['format_metadata' => ['duration_seconds' => 3600, 'chapter_count' => 12]]);
        $wave = 'RIFF'.pack('V', 52).'WAVEfmt '.pack('VvvVVvv', 16, 1, 1, 8000, 16000, 2, 16).'data'.pack('V', 16).str_repeat("\0", 16);
        $this->upload($id, $audio, 'master', UploadedFile::fake()->createWithContent('audio.wav', $wave));
        $epub = $this->edition($id, 'epub');
        $path = tempnam(sys_get_temp_dir(), 'epub');
        $zip = new \ZipArchive;
        $zip->open($path, \ZipArchive::OVERWRITE);
        $zip->addFromString('mimetype', 'application/epub+zip');
        $zip->addFromString('META-INF/container.xml', '<?xml version="1.0"?><container/>');
        $zip->close();
        $content = file_get_contents($path);
        unlink($path);
        $this->upload($id, $epub, 'master', UploadedFile::fake()->createWithContent('book.epub', $content));
        $this->assertDatabaseCount('edition_files', 2);
    }

    public function test_upload_hash_expiry_and_foreign_intent_cannot_be_bypassed(): void
    {
        $id = $this->create();
        $edition = $this->edition($id);
        $file = UploadedFile::fake()->createWithContent('master.pdf', "%PDF-1.4\n%%EOF");
        $intent = $this->postJson('/api/v1/seller/files/upload-intents', ['version' => $this->version($id), 'edition_id' => $edition, 'kind' => 'master', 'filename' => 'master.pdf', 'size_bytes' => $file->getSize(), 'mime' => 'application/pdf', 'hash_sha256' => str_repeat('a', 64)])->assertOk()->json('data');
        $url = '/api/v1'.$intent['upload_path'];
        $this->post($url, ['file' => $file], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->seller();
        $this->post($url, ['file' => $file], ['Accept' => 'application/json'])->assertNotFound();
        Sanctum::actingAs($this->owner);
        $this->travel(16)->minutes();
        $this->post($url, ['file' => $file], ['Accept' => 'application/json'])->assertForbidden();
        $this->travelBack();
        $this->assertDatabaseCount('edition_files', 0);
    }

    public function test_unselected_edition_is_not_published_and_finance_cannot_review(): void
    {
        $book = $this->prepared();
        $other = $this->edition($book['id'], 'pdf');
        $this->upload($book['id'], $other, 'master');
        $this->postJson('/api/v1/seller/books/'.$book['id'].'/rights', ['version' => $this->version($book['id']), 'edition_id' => $other, 'territory' => 'US', 'valid_from' => today()->toDateString(), 'declaration_version' => 'catalog-v1', 'attested' => true])->assertOk();
        $submission = $this->submit($book['id']);
        $finance = User::factory()->create(['two_factor_confirmed_at' => now()]);
        $finance->assignRole('finance_admin');
        Sanctum::actingAs($finance, ['mfa']);
        $this->getJson('/api/v1/admin/book-submissions')->assertForbidden();
        $this->staff();
        $this->postJson('/api/v1/admin/book-submissions/'.$submission.'/approve', ['reason_code' => 'partial', 'notes' => 'Only the first edition is approved.', 'approved_edition_ids' => [$book['edition']]])->assertOk();
        $this->getJson('/api/v1/books/'.$book['slug'].'/editions')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.edition_id', $book['edition']);
        $this->assertDatabaseHas('editions', ['id' => $other, 'status' => 'rejected']);
    }

    public function test_collection_respects_currency_and_territory(): void
    {
        $book = $this->prepared();
        $submission = $this->submit($book['id']);
        $this->staff();
        $this->approve($submission);
        $collection = DB::table('featured_collections')->insertGetId(['slug' => 'staff-picks', 'title' => 'Staff Picks', 'published' => true]);
        DB::table('collection_books')->insert(['collection_id' => $collection, 'book_id' => DB::table('editions')->where('id', $book['edition'])->value('book_id'), 'sort_order' => 0]);
        $this->getJson('/api/v1/collections/staff-picks?currency=CAD&territory=US')
            ->assertOk()->assertJsonCount(1, 'data.books')->assertJsonPath('data.books.0.editions.0.currency', 'CAD');
        $this->getJson('/api/v1/collections/staff-picks?territory=CA')->assertOk()->assertJsonCount(0, 'data.books');
        $this->getJson('/api/v1/collections/staff-picks?currency=EUR')->assertUnprocessable();
    }

    public function test_postgresql_rejects_modification_of_submitted_snapshot(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            $this->markTestSkipped('PostgreSQL trigger protection.');
        }
        $book = $this->prepared();
        $submission = $this->submit($book['id']);
        $this->expectException(QueryException::class);
        DB::transaction(fn () => DB::table('book_submissions')->where('id', $submission)->update(['immutable_snapshot' => '{}']));
    }

    public function test_gallery_images_are_scanned_and_removal_updates_the_live_product_without_approval(): void
    {
        $book = $this->prepared();
        $first = $this->upload($book['id'], $book['edition'], 'gallery');
        $second = $this->upload($book['id'], $book['edition'], 'gallery');
        $this->getJson('/api/v1/seller/books/'.$book['id'])->assertOk()->assertJsonCount(4, 'data.files');
        $this->get('/api/v1/seller/files/'.$first.'/preview')->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $submission = $this->submit($book['id']);
        $this->deleteJson('/api/v1/seller/files/'.$second, ['version' => $this->version($book['id'])])->assertConflict();
        $this->staff();
        $this->approve($submission);
        $public = $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonCount(2, 'data.images');
        $this->assertStringNotContainsString('private_storage_key', $public->getContent());
        $bookId = DB::table('seller_listings')->find($book['id'])->book_id;
        $this->get('/api/v1/books/'.$bookId.'/images/'.$first)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->get('/api/v1/books/'.$bookId.'/images/'.$book['master'])->assertNotFound();
        Sanctum::actingAs($this->owner);
        $version = $this->version($book['id']);
        $this->deleteJson('/api/v1/seller/files/'.$second, ['version' => $version - 1])->assertConflict();
        $this->deleteJson('/api/v1/seller/files/'.$second, ['version' => $version])->assertOk();
        $this->getJson('/api/v1/seller/books/'.$book['id'])->assertJsonCount(3, 'data.files');
        $this->get('/api/v1/seller/files/'.$second.'/preview')->assertNotFound();
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonCount(1, 'data.images');
        $next = $this->submit($book['id']);
        $this->staff();
        $this->approve($next);
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonCount(1, 'data.images');
        $this->get('/api/v1/books/'.$bookId.'/images/'.$second)->assertNotFound();
    }

    public function test_file_preview_and_deletion_reject_foreign_owners_and_unscanned_files(): void
    {
        $book = $this->prepared();
        DB::table('edition_files')->where('id', $book['master'])->update(['scanning_status' => 'pending', 'validation_status' => 'scanning']);
        $this->getJson('/api/v1/seller/files/'.$book['master'].'/preview')->assertConflict();
        $this->get('/api/v1/seller/files/'.$book['cover'].'/preview')->assertOk();
        $this->seller();
        $this->getJson('/api/v1/seller/files/'.$book['cover'].'/preview')->assertNotFound();
        $this->deleteJson('/api/v1/seller/files/'.$book['cover'], ['version' => 0])->assertNotFound();
    }

    public function test_replacing_a_gallery_image_keeps_the_other_images_and_old_published_bytes(): void
    {
        $book = $this->prepared();
        $first = $this->upload($book['id'], $book['edition'], 'gallery');
        $second = $this->upload($book['id'], $book['edition'], 'gallery');
        $replacement = $this->upload($book['id'], $book['edition'], 'gallery', null, 'clean', $first);
        $ids = array_column($this->getJson('/api/v1/seller/books/'.$book['id'])->assertOk()->json('data.files'), 'id');
        $this->assertNotContains($first, $ids);
        $this->assertContains($second, $ids);
        $this->assertContains($replacement, $ids);
        Storage::disk('local')->assertExists(DB::table('edition_files')->where('id', $first)->value('private_storage_key'));
        $this->get('/api/v1/seller/files/'.$replacement.'/preview')->assertOk();
    }

    public function test_published_images_update_without_approval_and_do_not_publish_draft_metadata(): void
    {
        $book = $this->prepared();
        $submission = $this->submit($book['id']);
        $this->staff();
        $this->approve($submission);
        Sanctum::actingAs($this->owner);
        $cover = $this->upload($book['id'], $book['edition'], 'cover');
        $this->assertDatabaseHas('seller_listings', ['id' => $book['id'], 'status' => 'approved']);
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonPath('data.cover_url', rtrim(config('app.url'), '/').'/api/v1/books/'.DB::table('seller_listings')->find($book['id'])->book_id.'/cover?v='.$cover);
        $this->patchJson('/api/v1/seller/books/'.$book['id'], ['version' => $this->version($book['id']), 'title' => 'Private draft title'])->assertOk();
        $gallery = $this->upload($book['id'], $book['edition'], 'gallery');
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonCount(1, 'data.images')->assertJsonPath('data.images.0.id', $gallery)->assertJsonPath('data.title', 'Original title');
        $this->assertDatabaseCount('book_submissions', 1);
        $bookId = DB::table('seller_listings')->find($book['id'])->book_id;
        $this->get('/api/v1/books/'.$bookId.'/images/'.$gallery)->assertOk();
        $this->get('/api/v1/books/'.$bookId.'/images/'.$book['master'])->assertNotFound();
        $this->deleteJson('/api/v1/seller/files/'.$gallery, ['version' => $this->version($book['id'])])->assertOk();
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonCount(0, 'data.images');
        $this->get('/api/v1/books/'.$bookId.'/images/'.$gallery)->assertNotFound();
    }

    public function test_image_scan_can_be_retried_and_keeps_the_last_clean_cover_while_unavailable(): void
    {
        $book = $this->prepared();
        $submission = $this->submit($book['id']);
        $this->staff();
        $this->approve($submission);
        Sanctum::actingAs($this->owner);
        $file = UploadedFile::fake()->image('new-cover.jpg', 600, 900);
        $intent = $this->postJson('/api/v1/seller/files/upload-intents', ['edition_id' => $book['edition'], 'kind' => 'cover', 'filename' => 'new-cover.jpg', 'mime' => 'image/jpeg', 'size_bytes' => $file->getSize(), 'hash_sha256' => hash_file('sha256', $file->getRealPath()), 'alt_text' => 'Updated full cover', 'version' => $this->version($book['id'])])->assertOk()->json('data');
        $id = $this->post('/api/v1'.$intent['upload_path'], ['file' => $file], ['Accept' => 'application/json'])->assertOk()->json('data.id');
        $this->mock(MalwareScanner::class)->shouldReceive('scan')->andThrow(new \RuntimeException('Scanner temporarily offline'));
        $this->postJson('/api/v1/seller/files/'.$id.'/complete')->assertOk()->assertJsonPath('data.scanning_status', 'pending')->assertJsonPath('data.validation_status', 'scanning');
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonPath('data.cover_alt_text', 'Illustrated cover for the book');
        $this->mock(MalwareScanner::class)->shouldReceive('scan')->andReturn('clean');
        $this->postJson('/api/v1/seller/files/'.$id.'/complete')->assertOk()->assertJsonPath('data.validation_status', 'validated')->assertJsonPath('data.scan_error', null);
        $this->getJson('/api/v1/books/'.$book['slug'])->assertOk()->assertJsonPath('data.cover_alt_text', 'Updated full cover');
    }

    public function test_thin_spine_image_is_rejected_as_a_front_cover(): void
    {
        $id = $this->create();
        $edition = $this->edition($id);
        $file = UploadedFile::fake()->image('spine.jpg', 300, 2000);
        $intent = $this->postJson('/api/v1/seller/files/upload-intents', ['edition_id' => $edition, 'kind' => 'cover', 'filename' => 'spine.jpg', 'mime' => 'image/jpeg', 'size_bytes' => $file->getSize(), 'hash_sha256' => hash_file('sha256', $file->getRealPath()), 'alt_text' => 'Thin book spine', 'version' => $this->version($id)])->assertOk()->json('data');
        $this->post('/api/v1'.$intent['upload_path'], ['file' => $file], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->assertDatabaseCount('edition_files', 0);
    }

    public function test_retry_rejects_a_legacy_pending_spine_cover_instead_of_publishing_it(): void
    {
        $book = $this->prepared();
        $file = UploadedFile::fake()->image('old-spine.jpg', 300, 2000);
        $row = (array) DB::table('edition_files')->find($book['cover']);
        unset($row['id']);
        $row['private_storage_key'] = 'legacy/spine.jpg';
        $row['cover_derivative_key'] = null;
        $row['scanning_status'] = 'pending';
        $row['validation_status'] = 'scanning';
        $row['version'] = 2;
        $id = DB::table('edition_files')->insertGetId($row);
        Storage::disk('local')->put($row['private_storage_key'], file_get_contents($file->getRealPath()));
        $listing = DB::table('seller_listings')->find($book['id']);
        $snapshot = json_decode(DB::table('listing_revisions')->where('id', $listing->working_revision_id)->value('metadata_snapshot'), true);
        $snapshot['file_ids'][] = $id;
        DB::table('listing_revisions')->where('id', $listing->working_revision_id)->update(['metadata_snapshot' => json_encode($snapshot)]);
        $this->mock(MalwareScanner::class)->shouldReceive('scan')->andReturn('clean');
        $this->postJson('/api/v1/seller/files/'.$id.'/complete')->assertOk()->assertJsonPath('data.validation_status', 'rejected');
        $this->getJson('/api/v1/seller/files/'.$id.'/preview')->assertConflict();
    }
}
