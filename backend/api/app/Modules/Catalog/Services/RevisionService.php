<?php

namespace App\Modules\Catalog\Services;

use App\Jobs\SyncBookSearch;
use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RevisionService
{
    public const FORMATS = ['epub', 'pdf', 'paperback', 'hardcover', 'audiobook'];

    public const LANGUAGES = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ur', 'ar', 'hi', 'zh', 'ja'];

    public function legacySnapshot(object $listing): array
    {
        $book = (array) DB::table('books')->find($listing->book_id);
        $contributors = DB::table('book_contributors')->join('authors', 'authors.id', '=', 'book_contributors.author_id')->where('book_id', $listing->book_id)->get(['authors.id', 'authors.name', 'authors.slug', 'contributor_role as role', 'sort_order'])->map(fn ($v) => (array) $v)->all();
        $editions = DB::table('skus')->join('editions', 'editions.id', '=', 'skus.edition_id')->where('listing_id', $listing->id)->get(['editions.*', 'skus.id as sku_id', 'skus.sku_code', 'skus.active', 'skus.fulfillment_method'])->map(function ($e) {
            $e->specifications = json_decode($e->specifications ?? '{}', true);

            return (array) $e;
        })->all();
        $rights = DB::table('rights_grants')->where('seller_listing_id', $listing->id)->get(['id', 'edition_id', 'territory', 'format_right', 'valid_from', 'valid_until', 'status', 'declaration_version', 'right_type'])->map(fn ($v) => (array) $v)->all();
        $files = DB::table('edition_files')->whereIn('edition_id', array_column($editions, 'id'))->get(['id', 'edition_id', 'file_role', 'version', 'mime', 'size', 'scanning_status', 'validation_status', 'alt_text', 'original_extension'])->map(fn ($v) => (array) $v)->all();

        return ['book' => array_intersect_key($book, array_flip(['id', 'title', 'subtitle', 'synopsis', 'language', 'slug', 'publisher_id', 'cover_url'])), 'contributors' => $contributors, 'category_ids' => DB::table('book_categories')->where('book_id', $listing->book_id)->pluck('category_id')->all(), 'editions' => $editions, 'rights' => $rights, 'file_ids' => array_column($files, 'id'), 'legacy_import' => true];
    }

    public function snapshot(object $listing): array
    {
        if ($listing->working_revision_id) {
            return json_decode(DB::table('listing_revisions')->where('id', $listing->working_revision_id)->value('metadata_snapshot'), true, 512, JSON_THROW_ON_ERROR);
        }

        return $this->legacySnapshot($listing);
    }

    public function editable(Request $request, int $id): object
    {
        $listing = app(CatalogService::class)->listing($request, $id, true);
        abort_if(in_array($listing->status, ['submitted', 'in_review', 'pending', 'suspended', 'archived'], true), 409, 'This listing cannot be edited in its current state.');
        $request->validate(['version' => 'required|integer|min:0']);
        abort_unless($listing->lock_version === (int) $request->input('version'), 409, 'This draft changed. Refresh before editing.');

        return $listing;
    }

    public function save(object $listing, array $snapshot, string $action): object
    {
        if ($listing->status === 'approved' && ! $listing->active_revision_id) {
            $legacyNumber = 1 + (int) DB::table('listing_revisions')->where('listing_id', $listing->id)->max('revision_number');
            $legacyId = DB::table('listing_revisions')->insertGetId(['listing_id' => $listing->id, 'revision_number' => $legacyNumber, 'metadata_snapshot' => json_encode($this->legacySnapshot($listing)), 'approved_at' => $listing->approved_at ?? now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('seller_listings')->where('id', $listing->id)->update(['active_revision_id' => $legacyId]);
        }
        $before = ['version' => $listing->lock_version, 'status' => $listing->status];
        $revision = $listing->working_revision_id ? DB::table('listing_revisions')->find($listing->working_revision_id) : null;
        if (! $revision || $revision->approved_at || $revision->submitted_revision_id) {
            $number = 1 + (int) DB::table('listing_revisions')->where('listing_id', $listing->id)->max('revision_number');
            $revisionId = DB::table('listing_revisions')->insertGetId(['listing_id' => $listing->id, 'revision_number' => $number, 'metadata_snapshot' => json_encode($snapshot), 'created_at' => now(), 'updated_at' => now()]);
        } else {
            $revisionId = $revision->id;
            DB::table('listing_revisions')->where('id', $revisionId)->update(['metadata_snapshot' => json_encode($snapshot), 'updated_at' => now()]);
        }
        DB::table('seller_listings')->where('id', $listing->id)->update(['working_revision_id' => $revisionId, 'status' => 'draft', 'lock_version' => $listing->lock_version + 1, 'updated_at' => now()]);
        $this->audit($listing, $action, $before, ['version' => $listing->lock_version + 1, 'revision_id' => $revisionId]);

        return DB::table('seller_listings')->find($listing->id);
    }

    public function audit(object $listing, string $action, array $before = [], array $after = []): void
    {
        DB::table('catalog_audit_events')->insert(['actor_id' => auth()->id(), 'seller_id' => $listing->seller_id, 'listing_id' => $listing->id, 'action' => $action, 'before_json' => json_encode($before), 'after_json' => json_encode($after), 'request_id' => request()->attributes->get('request_id', (string) Str::uuid()), 'created_at' => now()]);
        Audit::record($action, 'listing:'.$listing->id, $after);
    }

    public function bookRules(bool $creating = false): array
    {
        return ['title' => ($creating ? 'required' : 'sometimes|required').'|string|max:200', 'synopsis' => ($creating ? 'required' : 'sometimes|required').'|string|max:20000', 'subtitle' => 'nullable|string|max:200', 'language' => 'sometimes|in:'.implode(',', self::LANGUAGES), 'publisher_id' => 'nullable|exists:publishers,id', 'author' => ($creating ? 'required_without:contributors' : 'sometimes').'|string|max:120', 'category_ids' => 'sometimes|array|max:20', 'category_ids.*' => ['integer', Rule::exists('categories', 'id')->where('active', true)->whereNull('deleted_at')], 'category_id' => 'nullable|integer|exists:categories,id', 'contributors' => 'sometimes|array|min:1|max:30', 'contributors.*.name' => 'required|string|max:120', 'contributors.*.role' => 'required|in:author,editor,translator,narrator,illustrator'];
    }

    public function updateMetadata(array $snapshot, array $data): array
    {
        foreach (['title', 'subtitle', 'synopsis', 'language', 'publisher_id'] as $key) {
            if (array_key_exists($key, $data)) {
                $snapshot['book'][$key] = is_string($data[$key]) ? trim(strip_tags($data[$key])) : $data[$key];
            }
        }
        if (isset($data['contributors'])) {
            $snapshot['contributors'] = array_map(fn ($v) => ['name' => trim(strip_tags($v['name'])), 'role' => $v['role']], $data['contributors']);
        } elseif (isset($data['author'])) {
            $snapshot['contributors'] = [['name' => trim(strip_tags($data['author'])), 'role' => 'author']];
        }
        if (isset($data['category_ids']) || isset($data['category_id'])) {
            $snapshot['category_ids'] = array_values(array_unique($data['category_ids'] ?? [$data['category_id']]));
            abort_unless(DB::table('categories')->whereIn('id', $snapshot['category_ids'])->where('active', true)->count() === count($snapshot['category_ids']), 422, 'Select active categories.');
        }

        return $snapshot;
    }

    public function isbn(?string $value, ?int $editionId = null): ?string
    {
        if (! $value) {
            return null;
        }
        $value = strtoupper(str_replace(['-', ' '], '', $value));
        $valid = false;
        if (preg_match('/^\d{9}[\dX]$/', $value)) {
            $sum = 0;
            for ($i = 0; $i < 10; $i++) {
                $sum += (10 - $i) * ($value[$i] === 'X' ? 10 : (int) $value[$i]);
            }
            $valid = $sum % 11 === 0;
            if ($valid) {
                $value = '978'.substr($value, 0, 9);
                $sum = 0;
                for ($i = 0; $i < 12; $i++) {
                    $sum += (int) $value[$i] * ($i % 2 ? 3 : 1);
                }
                $value .= (10 - $sum % 10) % 10;
            }
        } elseif (preg_match('/^97[89]\d{10}$/', $value)) {
            $sum = 0;
            for ($i = 0; $i < 13; $i++) {
                $sum += (int) $value[$i] * ($i % 2 ? 3 : 1);
            }
            $valid = $sum % 10 === 0;
        }
        if (! $valid) {
            throw ValidationException::withMessages(['isbn' => ['Enter an ISBN with a valid check digit.']]);
        }
        abort_if(DB::table('isbn_records')->where('isbn13', $value)->when($editionId, fn ($q) => $q->where('edition_id', '<>', $editionId))->exists() || DB::table('editions')->where('isbn', $value)->when($editionId, fn ($q) => $q->where('id', '<>', $editionId))->exists(), 409, 'ISBN is already assigned to another edition.');

        return $value;
    }

    public function files(array $snapshot): array
    {
        return DB::table('edition_files')->whereIn('id', $snapshot['file_ids'] ?? [])->get(['id', 'edition_id', 'file_role', 'version', 'mime', 'size', 'hash', 'scanning_status', 'validation_status', 'alt_text', 'original_extension'])->map(fn ($f) => (array) $f)->all();
    }

    public function issues(array $snapshot, ?array $editionIds = null): array
    {
        $issues = [];
        foreach (['title', 'synopsis', 'language'] as $field) {
            if (empty($snapshot['book'][$field])) {
                $issues['book.'.$field][] = 'Required before submission.';
            }
        }
        if (empty($snapshot['contributors'])) {
            $issues['contributors'][] = 'At least one contributor is required.';
        }
        if (empty(array_filter($snapshot['editions'], fn ($edition) => ($edition['status'] ?? 'draft') !== 'disabled'))) {
            $issues['editions'][] = 'Add at least one edition.';
        }
        $files = $this->files($snapshot);
        foreach ($files as $file) {
            if ($file['file_role'] === 'gallery' && ($file['scanning_status'] !== 'clean' || $file['validation_status'] !== 'validated')) {
                $issues['gallery'][] = 'All product images must pass scanning before submission. Remove or replace rejected images.';
            }
        }
        $validFiles = array_filter($files, fn ($f) => $f['scanning_status'] === 'clean' && ($f['validation_status'] === null || $f['validation_status'] === 'validated'));
        if (! array_filter($validFiles, fn ($f) => $f['file_role'] === 'cover')) {
            $issues['cover'][] = 'Upload a validated cover with alt text.';
        }
        foreach ($snapshot['editions'] as $edition) {
            if ($editionIds !== null && ! in_array($edition['id'], $editionIds, true)) {
                continue;
            }
            if (($edition['status'] ?? 'draft') === 'disabled') {
                continue;
            }
            $key = 'editions.'.$edition['id'];
            $format = $edition['edition_format'];
            $print = in_array($format, ['paperback', 'hardcover'], true);
            foreach ($print ? ['trim_width_mm', 'trim_height_mm', 'page_count', 'binding'] : ($format === 'audiobook' ? ['duration_seconds', 'chapter_count'] : []) as $field) {
                if (empty($edition['specifications'][$field])) {
                    $issues[$key.'.format_metadata.'.$field][] = 'Required for this format.';
                }
            }
            foreach ($print ? ['print', 'print_cover'] : ['master'] as $role) {
                if (! array_filter($validFiles, fn ($f) => $f['edition_id'] === $edition['id'] && $f['file_role'] === $role)) {
                    $issues[$key.'.files'][] = 'A validated '.$role.' file is required.';
                }
            }
            $rights = array_filter($snapshot['rights'] ?? [], fn ($r) => $r['edition_id'] === $edition['id'] && $r['format_right'] === $format && in_array($r['territory'], ['US', 'CA'], true) && $r['valid_from'] <= today()->toDateString() && (empty($r['valid_until']) || $r['valid_until'] >= today()->toDateString()) && ! in_array($r['status'] ?? 'declared', ['rejected', 'expired'], true));
            if (! $rights) {
                $issues[$key.'.rights'][] = 'Declare current format-specific US and/or CA distribution rights.';
            }
        }

        return $issues;
    }

    public function submit(Request $request, int $id): array
    {
        return DB::transaction(function () use ($request, $id) {
            $listing = $this->editable($request, $id);
            $snapshot = $this->snapshot($listing);
            $issues = $this->issues($snapshot);
            if ($issues) {
                throw ValidationException::withMessages($issues);
            }
            foreach ($snapshot['editions'] as &$edition) {
                if ($edition['status'] !== 'disabled') {
                    $edition['status'] = 'ready_for_review';
                    DB::table('editions')->where('id', $edition['id'])->whereIn('status', ['draft', 'rejected'])->update(['status' => 'ready_for_review']);
                }
            }
            unset($edition);
            foreach ($snapshot['rights'] as &$right) {
                $right['status'] = 'in_review';
            }
            unset($right);
            $listing = $this->save($listing, $snapshot, 'catalog.revision_prepared');
            $revision = DB::table('listing_revisions')->find($listing->working_revision_id);
            $snapshot['files'] = $this->files($snapshot);
            $submission = DB::table('book_submissions')->insertGetId(['listing_id' => $id, 'revision_id' => $revision->id, 'revision_number' => $revision->revision_number, 'submitted_by' => $request->user()->id, 'submitted_at' => now(), 'status' => 'submitted', 'decision' => 'pending', 'immutable_snapshot' => json_encode($snapshot), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('listing_revisions')->where('id', $revision->id)->update(['submitted_revision_id' => $submission]);
            DB::table('seller_listings')->where('id', $id)->update(['status' => 'submitted', 'submitted_at' => now()]);
            $this->audit($listing, 'catalog.submitted', [], ['submission_id' => $submission, 'revision' => $revision->revision_number]);

            return ['data' => ['id' => $submission, 'status' => 'submitted', 'version' => $listing->lock_version, 'revision_number' => $revision->revision_number]];
        });
    }

    public function decision(Request $request, int $id, string $decision): array
    {
        abort_unless($request->user()->status === 'active' && $request->user()->hasVerifiedEmail() && $request->user()->can('catalog.review'), 403);
        $data = $request->validate(['notes' => 'required|string|min:10|max:4000', 'reason_code' => 'required|string|max:80', 'approved_edition_ids' => 'sometimes|array|min:1', 'approved_edition_ids.*' => 'integer|distinct']);

        return DB::transaction(function () use ($request, $id, $decision, $data) {
            $submission = DB::table('book_submissions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            $listing = DB::table('seller_listings')->where('id', $submission->listing_id)->lockForUpdate()->first() ?? abort(404);
            if ($submission->status === $decision) {
                return ['data' => ['id' => $id, 'status' => $decision], 'meta' => ['idempotent' => true]];
            }
            abort_unless(in_array($submission->status, ['submitted', 'in_review'], true) && in_array($listing->status, ['submitted', 'in_review'], true), 409, 'Submission was already decided or withdrawn.');
            $snapshot = json_decode($submission->immutable_snapshot, true, 512, JSON_THROW_ON_ERROR);
            $approved = $data['approved_edition_ids'] ?? array_column(array_filter($snapshot['editions'], fn ($e) => $e['status'] !== 'disabled'), 'id');
            $approved = array_map('intval', $approved);
            abort_if(array_intersect($approved, array_column(array_filter($snapshot['editions'], fn ($edition) => $edition['status'] === 'disabled'), 'id')), 422, 'Disabled editions cannot be approved.');
            abort_unless(count(array_diff($approved, array_column($snapshot['editions'], 'id'))) === 0, 422, 'Unknown edition in decision.');
            if ($decision === 'approved') {
                abort_if($submission->submitted_by === $request->user()->id || DB::table('seller_members')->where('seller_id', $listing->seller_id)->where('user_id', $request->user()->id)->exists(), 403, 'Independent review is required.');
                abort_unless(DB::table('sellers')->where('id', $listing->seller_id)->where('status', 'approved')->exists(), 409, 'Seller access is no longer approved.');
                $issues = $this->issues($snapshot, $approved);
                if ($issues || ! $approved) {
                    throw ValidationException::withMessages($issues ?: ['editions' => ['Approve at least one eligible edition.']]);
                }
                $this->publish($listing, $submission, $snapshot, $approved, $request->user()->id);
            }
            DB::table('book_submissions')->where('id', $id)->update(['status' => $decision, 'decision' => $decision, 'reviewer_id' => $request->user()->id, 'notes' => $data['notes'], 'updated_at' => now()]);
            DB::table('moderation_reviews')->insert(['submission_id' => $id, 'reviewer_id' => $request->user()->id, 'decision' => $decision, 'reason_code' => $data['reason_code'], 'notes' => strip_tags($data['notes']), 'edition_decisions' => json_encode(['approved_edition_ids' => $decision === 'approved' ? $approved : []]), 'decided_at' => now()]);
            DB::table('seller_listings')->where('id', $listing->id)->update(['status' => $decision, 'reviewed_by' => $request->user()->id, 'updated_at' => now()]);
            $this->audit($listing, 'catalog.'.$decision, ['status' => $listing->status], ['submission_id' => $id, 'revision' => $submission->revision_number]);

            return ['data' => ['id' => $id, 'status' => $decision]];
        }, 3);
    }

    private function publish(object $listing, object $submission, array $snapshot, array $approved, int $reviewer): void
    {
        $book = $snapshot['book'];
        DB::table('books')->where('id', $listing->book_id)->update(['title' => $book['title'], 'subtitle' => $book['subtitle'] ?? null, 'synopsis' => $book['synopsis'], 'language' => $book['language'], 'publisher_id' => $book['publisher_id'] ?? null, 'status' => 'published', 'publication_status' => 'active', 'cover_url' => rtrim(config('app.url'), '/').'/api/v1/books/'.$listing->book_id.'/cover', 'updated_at' => now()]);
        DB::table('book_contributors')->where('book_id', $listing->book_id)->delete();
        foreach ($snapshot['contributors'] as $index => $contributor) {
            $author = $contributor['id'] ?? DB::table('authors')->insertGetId(['name' => $contributor['name'], 'slug' => Str::slug($contributor['name']).'-'.Str::lower(Str::random(10)), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('book_contributors')->insertOrIgnore(['book_id' => $listing->book_id, 'author_id' => $author, 'contributor_role' => $contributor['role'], 'sort_order' => $index]);
        }
        DB::table('book_categories')->where('book_id', $listing->book_id)->delete();
        foreach ($snapshot['category_ids'] ?? [] as $category) {
            DB::table('book_categories')->insert(['book_id' => $listing->book_id, 'category_id' => $category]);
        }
        foreach ($snapshot['editions'] as &$edition) {
            $edition['status'] = in_array($edition['id'], $approved, true) ? 'approved' : 'rejected';
            DB::table('editions')->where('id', $edition['id'])->update(['edition_format' => $edition['edition_format'], 'isbn' => $edition['isbn'] ?? null, 'edition_label' => $edition['edition_label'] ?? null, 'language' => $edition['language'] ?? $book['language'], 'publication_date' => $edition['publication_date'] ?? null, 'specifications' => json_encode($edition['specifications'] ?? []), 'status' => $edition['status'], 'updated_at' => now()]);
        }
        unset($edition);
        foreach ($snapshot['rights'] as &$right) {
            $right['status'] = in_array($right['edition_id'], $approved, true) ? 'accepted' : 'rejected';
            DB::table('rights_grants')->updateOrInsert(['seller_listing_id' => $listing->id, 'edition_id' => $right['edition_id'], 'territory' => $right['territory']], ['format_right' => $right['format_right'], 'valid_from' => $right['valid_from'], 'valid_until' => $right['valid_until'] ?? null, 'evidence_key' => 'declaration:'.$submission->id, 'status' => $right['status'], 'declaration_version' => $right['declaration_version'], 'right_type' => 'distribution', 'created_at' => now(), 'updated_at' => now()]);
        }
        unset($right);
        DB::table('listing_revisions')->where('id', $submission->revision_id)->update(['metadata_snapshot' => json_encode($snapshot), 'approved_at' => now()]);
        DB::table('seller_listings')->where('id', $listing->id)->update(['active_revision_id' => $submission->revision_id, 'approved_at' => now(), 'reviewed_by' => $reviewer]);
        SyncBookSearch::dispatch($listing->book_id)->afterCommit();
    }

    private function publicListing(int $bookId): ?object
    {
        return DB::table('seller_listings')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')->where('seller_listings.book_id', $bookId)->whereNotIn('seller_listings.status', ['suspended', 'archived'])->where('sellers.status', 'approved')->whereNotNull('active_revision_id')->orderBy('seller_listings.id')->select('seller_listings.*')->first();
    }

    public function publicSnapshot(int $bookId): ?array
    {
        $listing = $this->publicListing($bookId);
        if (! $listing) {
            return null;
        }

        return json_decode(DB::table('listing_revisions')->where('id', $listing->active_revision_id)->value('metadata_snapshot'), true);
    }

    public function publicImageFiles(int $bookId, string $role): Collection
    {
        $listing = $this->publicListing($bookId);
        if (! $listing || ! in_array($role, ['cover', 'gallery'], true)) {
            return collect();
        }
        $current = DB::table('edition_files')->where('listing_id', $listing->id)->whereIn('id', $this->snapshot($listing)['file_ids'])->where('file_role', $role)->orderBy('id')->get();
        $clean = $current->filter(fn ($file) => $file->scanning_status === 'clean' && $file->validation_status === 'validated' && $file->cover_derivative_key);
        if ($role === 'cover' && $current->isNotEmpty() && $clean->isEmpty()) {
            $approved = $this->publicSnapshot($bookId);

            return DB::table('edition_files')->where('listing_id', $listing->id)->whereIn('id', $approved['file_ids'])->where('file_role', 'cover')->where('scanning_status', 'clean')->where('validation_status', 'validated')->whereNotNull('cover_derivative_key')->orderBy('id')->get();
        }

        return $clean->values();
    }
}
