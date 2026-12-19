<?php

namespace App\Http\Controllers;

use App\Jobs\SyncBookSearch;
use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Catalog\Services\RevisionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CatalogWorkflowController extends Controller
{
    public function __construct(private RevisionService $revisions, private CatalogService $catalog) {}

    public function options(): array
    {
        return ['data' => ['categories' => DB::table('categories')->where('active', true)->whereNull('deleted_at')->orderBy('sort_order')->get(['id', 'name']), 'publishers' => DB::table('publishers')->orderBy('name')->limit(200)->get(['id', 'name'])]];
    }

    public function index(Request $request): array
    {
        $data = $request->validate(['status' => 'sometimes|in:draft,submitted,in_review,changes_requested,approved,rejected,suspended,archived', 'page' => 'sometimes|integer|min:1', 'per_page' => 'sometimes|integer|min:1|max:50']);
        $page = DB::table('seller_listings')->where('seller_id', $request->attributes->get('seller')->id)->when(isset($data['status']), fn ($q) => $q->where('status', $data['status']))->orderByDesc('id')->paginate($data['per_page'] ?? 30);
        $items = collect($page->items())->map(function ($listing) {
            $snapshot = $this->revisions->snapshot($listing);

            return [...(array) $listing, 'title' => $snapshot['book']['title'], 'slug' => $snapshot['book']['slug'], 'version' => $listing->lock_version, 'revision_number' => $listing->working_revision_id ? DB::table('listing_revisions')->where('id', $listing->working_revision_id)->value('revision_number') : 0];
        });

        return ['data' => $items, 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]];
    }

    public function create(Request $request): array
    {
        $data = $request->validate($this->revisions->bookRules(true));

        return DB::transaction(function () use ($request, $data) {
            $book = DB::table('books')->insertGetId(['title' => trim(strip_tags($data['title'])), 'synopsis' => trim(strip_tags($data['synopsis'])), 'language' => $data['language'] ?? 'en', 'slug' => Str::slug($data['title']).'-'.Str::lower(Str::random(12)), 'status' => 'draft', 'publication_status' => 'draft', 'created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
            $id = DB::table('seller_listings')->insertGetId(['seller_id' => $request->attributes->get('seller')->id, 'book_id' => $book, 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()]);
            $listing = DB::table('seller_listings')->find($id);
            $snapshot = $this->revisions->updateMetadata($this->revisions->legacySnapshot($listing), $data);
            $this->revisions->save($listing, $snapshot, 'catalog.created');

            return $this->show($request, $id);
        });
    }

    public function show(Request $request, int $id): array
    {
        $listing = $this->catalog->listing($request, $id);
        $snapshot = $this->revisions->snapshot($listing);
        $snapshot['editions'] = array_map(function ($edition) {
            $edition['price_version'] = DB::table('skus')->where('id', $edition['sku_id'])->value('price_version');
            $edition['has_existing_prices'] = DB::table('edition_prices')->where('sku_id', $edition['sku_id'])->where('active', true)->exists();

            return $edition;
        }, $snapshot['editions']);
        $revision = $listing->working_revision_id ? DB::table('listing_revisions')->find($listing->working_revision_id) : null;

        return ['data' => [...$listing->toArray(), 'version' => $listing->lock_version, 'revision_number' => $revision?->revision_number ?? 0, ...$snapshot, 'files' => $this->revisions->files($snapshot)]];
    }

    public function update(Request $request, int $id): array
    {
        $data = $request->validate($this->revisions->bookRules());

        return DB::transaction(function () use ($request, $id, $data) {
            $listing = $this->revisions->editable($request, $id);
            $snapshot = $this->revisions->updateMetadata($this->revisions->snapshot($listing), $data);
            $this->revisions->save($listing, $snapshot, 'catalog.metadata_edited');

            return $this->show($request, $id);
        });
    }

    public function editionRules(): array
    {
        return ['edition_format' => 'required|in:'.implode(',', RevisionService::FORMATS), 'edition_label' => 'nullable|string|max:120', 'language' => 'sometimes|in:'.implode(',', RevisionService::LANGUAGES), 'publication_date' => 'nullable|date_format:Y-m-d', 'isbn' => 'nullable|string|max:25', 'status' => 'sometimes|in:draft,disabled', 'specifications' => 'sometimes|array:trim_width_mm,trim_height_mm,page_count,binding,duration_seconds,chapter_count,pod_eligibility', 'specifications.trim_width_mm' => 'sometimes|numeric|min:75|max:400', 'specifications.trim_height_mm' => 'sometimes|numeric|min:100|max:500', 'specifications.page_count' => 'sometimes|integer|min:24|max:2000', 'specifications.binding' => 'sometimes|in:perfect_bound,casebound', 'specifications.duration_seconds' => 'sometimes|integer|min:1|max:604800', 'specifications.chapter_count' => 'sometimes|integer|min:1|max:2000', 'specifications.pod_eligibility' => 'sometimes|in:pending_provider_validation'];
    }

    public function addEdition(Request $request, int $id): array
    {
        $request->merge(['edition_format' => $request->input('format', $request->input('edition_format')), 'specifications' => $request->input('format_metadata', $request->input('specifications', []))]);
        $data = $request->validate($this->editionRules());

        return DB::transaction(function () use ($request, $id, $data) {
            $listing = $this->revisions->editable($request, $id);
            abort_if(count($this->revisions->snapshot($listing)['editions']) >= 20, 422, 'A listing supports up to 20 editions.');
            $isbn = $this->revisions->isbn($data['isbn'] ?? null);
            $edition = DB::table('editions')->insertGetId(['book_id' => $listing->book_id, 'edition_format' => $data['edition_format'], 'isbn' => $isbn, 'status' => 'draft', 'language' => $data['language'] ?? 'en', 'specifications' => json_encode($data['specifications']), 'created_at' => now(), 'updated_at' => now()]);
            if ($isbn) {
                DB::table('isbn_records')->insert(['isbn13' => $isbn, 'edition_id' => $edition, 'created_at' => now(), 'updated_at' => now()]);
            }
            $sku = DB::table('skus')->insertGetId(['listing_id' => $id, 'edition_id' => $edition, 'sku_code' => 'BM-'.Str::upper(Str::random(20)), 'fulfillment_method' => in_array($data['edition_format'], ['paperback', 'hardcover'], true) ? 'pod' : 'digital', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
            $snapshot = $this->revisions->snapshot($listing);
            $snapshot['editions'][] = ['id' => $edition, 'sku_id' => $sku, 'edition_format' => $data['edition_format'], 'isbn' => $isbn, 'status' => 'draft', 'edition_label' => $data['edition_label'] ?? null, 'language' => $data['language'] ?? $snapshot['book']['language'], 'publication_date' => $data['publication_date'] ?? null, 'specifications' => [...$data['specifications'], 'pod_eligibility' => 'pending_provider_validation']];
            $listing = $this->revisions->save($listing, $snapshot, 'catalog.edition_added');

            return ['data' => ['edition_id' => $edition, 'sku_id' => $sku, 'version' => $listing->lock_version]];
        });
    }

    public function updateEdition(Request $request, int $id): array
    {
        $sku = DB::table('skus')->where('edition_id', $id)->whereExists(fn ($q) => $q->selectRaw('1')->from('seller_listings')->whereColumn('seller_listings.id', 'skus.listing_id')->where('seller_id', $request->attributes->get('seller')->id))->first() ?? abort(404);

        return DB::transaction(function () use ($request, $id, $sku) {
            $listing = $this->revisions->editable($request, $sku->listing_id);
            $snapshot = $this->revisions->snapshot($listing);
            $index = array_search($id, array_column($snapshot['editions'], 'id'), true);
            abort_if($index === false, 404);
            $old = $snapshot['editions'][$index];
            $request->merge(['edition_format' => $old['edition_format'], 'specifications' => $request->input('format_metadata', $request->input('specifications', $old['specifications'] ?? []))]);
            $data = $request->validate($this->editionRules());
            if (array_key_exists('isbn', $data)) {
                $data['isbn'] = $this->revisions->isbn($data['isbn'], $id);
                if ($data['isbn']) {
                    DB::table('isbn_records')->updateOrInsert(['isbn13' => $data['isbn']], ['edition_id' => $id, 'created_at' => now(), 'updated_at' => now()]);
                }
            }
            $snapshot['editions'][$index] = [...$old, ...$data];
            $listing = $this->revisions->save($listing, $snapshot, 'catalog.edition_edited');

            return ['data' => ['edition_id' => $id, 'version' => $listing->lock_version]];
        });
    }

    public function rights(Request $request, int $id): array
    {
        $data = $request->validate(['edition_id' => 'required|integer', 'territory' => 'required|in:US,CA', 'valid_from' => 'required|date_format:Y-m-d', 'valid_until' => 'nullable|date_format:Y-m-d|after_or_equal:valid_from', 'declaration_version' => 'required|in:catalog-v1', 'attested' => 'required|accepted', 'evidence_file_id' => 'nullable|integer']);

        return DB::transaction(function () use ($request, $id, $data) {
            $listing = $this->revisions->editable($request, $id);
            $snapshot = $this->revisions->snapshot($listing);
            $edition = collect($snapshot['editions'])->firstWhere('id', $data['edition_id']) ?? abort(404);
            if (! empty($data['evidence_file_id'])) {
                abort_unless(DB::table('edition_files')->where('id', $data['evidence_file_id'])->where('listing_id', $id)->where('edition_id', $edition['id'])->where('file_role', 'rights')->where('scanning_status', 'clean')->exists(), 422, 'Validated rights evidence is required.');
            }
            $snapshot['rights'] = array_values(array_filter($snapshot['rights'], fn ($r) => ! ($r['edition_id'] === $edition['id'] && $r['territory'] === $data['territory'])));
            $snapshot['rights'][] = [...array_intersect_key($data, array_flip(['edition_id', 'territory', 'valid_from', 'valid_until', 'declaration_version'])), 'format_right' => $edition['edition_format'], 'status' => 'declared', 'attested_by' => $request->user()->id, 'attested_at' => now()->toIso8601String()];
            $listing = $this->revisions->save($listing, $snapshot, 'catalog.rights_declared');

            return ['data' => ['version' => $listing->lock_version, 'rights' => $snapshot['rights']]];
        });
    }

    public function validation(Request $request, int $id): array
    {
        $listing = $this->catalog->listing($request, $id);
        $issues = $this->revisions->issues($this->revisions->snapshot($listing));

        return ['data' => ['valid' => ! $issues, 'issues' => $issues, 'version' => $listing->lock_version, 'pod_eligibility' => 'pending_provider_validation']];
    }

    public function submit(Request $request, int $id): array
    {
        return $this->revisions->submit($request, $id);
    }

    public function reviews(Request $request, int $id): array
    {
        $this->catalog->listing($request, $id);

        return ['data' => DB::table('moderation_reviews')->join('book_submissions', 'book_submissions.id', '=', 'moderation_reviews.submission_id')->where('listing_id', $id)->orderByDesc('moderation_reviews.id')->get(['moderation_reviews.*', 'book_submissions.revision_number'])];
    }

    public function archive(Request $request, int $id): array
    {
        return DB::transaction(function () use ($request, $id) {
            $listing = $this->revisions->editable($request, $id);
            DB::table('seller_listings')->where('id', $id)->update(['status' => 'archived', 'lock_version' => $listing->lock_version + 1]);
            $this->revisions->audit($listing, 'catalog.archived');
            SyncBookSearch::dispatch($listing->book_id)->afterCommit();

            return ['data' => ['status' => 'archived']];
        });
    }

    public function queue(Request $request): array
    {
        $data = $request->validate(['status' => 'sometimes|in:submitted,in_review,approved,rejected,changes_requested', 'seller_id' => 'sometimes|integer', 'format' => 'sometimes|in:'.implode(',', RevisionService::FORMATS), 'from' => 'sometimes|date', 'to' => 'sometimes|date|after_or_equal:from', 'rights_flag' => 'sometimes|in:declared,accepted,expired', 'page' => 'sometimes|integer|min:1', 'per_page' => 'sometimes|integer|min:1|max:50']);
        $query = DB::table('book_submissions')->join('seller_listings', 'seller_listings.id', '=', 'book_submissions.listing_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')->whereNotNull('immutable_snapshot')->select('book_submissions.*', 'seller_listings.seller_id', 'sellers.display_name as seller_name');
        $query->where('book_submissions.status', $data['status'] ?? 'submitted');
        if (isset($data['seller_id'])) {
            $query->where('seller_id', $data['seller_id']);
        }
        if (isset($data['from'])) {
            $query->whereDate('book_submissions.submitted_at', '>=', $data['from']);
        }
        if (isset($data['to'])) {
            $query->whereDate('book_submissions.submitted_at', '<=', $data['to']);
        }
        if (isset($data['format'])) {
            $query->whereRaw("REPLACE(CAST(immutable_snapshot AS TEXT), ' ', '') LIKE ?", ['%"edition_format":"'.$data['format'].'"%']);
        }
        if (($data['rights_flag'] ?? null) === 'accepted') {
            $query->where('book_submissions.status', 'approved');
        } elseif (($data['rights_flag'] ?? null) === 'declared') {
            $query->whereIn('book_submissions.status', ['submitted', 'in_review', 'changes_requested']);
        } elseif (($data['rights_flag'] ?? null) === 'expired') {
            $expression = DB::getDriverName() === 'pgsql'
                ? "EXISTS (SELECT 1 FROM jsonb_array_elements(immutable_snapshot->'rights') r WHERE r->>'valid_until' < ?)"
                : "EXISTS (SELECT 1 FROM json_each(json_extract(immutable_snapshot, '$.rights')) r WHERE json_extract(r.value, '$.valid_until') < ?)";
            $query->whereRaw($expression, [today()->toDateString()]);
        }
        $page = $query->orderBy('book_submissions.submitted_at')->orderBy('book_submissions.id')->paginate($data['per_page'] ?? 30);

        return ['data' => collect($page->items())->map(function ($s) {
            $snapshot = json_decode($s->immutable_snapshot, true);
            unset($s->immutable_snapshot);
            $s->title = $snapshot['book']['title'];

            return $s;
        }), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]];
    }

    public function review(Request $request, int $id): array
    {
        $submission = DB::table('book_submissions')->find($id) ?? abort(404);
        abort_unless($submission->immutable_snapshot, 409, 'Legacy submission needs resubmission.');
        $snapshot = json_decode($submission->immutable_snapshot, true);

        return ['data' => ['submission' => (array) $submission, 'snapshot' => $snapshot, 'files' => $this->revisions->files($snapshot), 'issues' => $this->revisions->issues($snapshot), 'reviews' => DB::table('moderation_reviews')->where('submission_id', $id)->get()]];
    }

    public function startReview(Request $request, int $id): array
    {
        return DB::transaction(function () use ($request, $id) {
            $submission = DB::table('book_submissions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            $listing = DB::table('seller_listings')->where('id', $submission->listing_id)->lockForUpdate()->first() ?? abort(404);
            abort_unless(in_array($submission->status, ['submitted', 'in_review'], true) && in_array($listing->status, ['submitted', 'in_review'], true), 409);
            if ($submission->status === 'submitted') {
                DB::table('book_submissions')->where('id', $id)->update(['status' => 'in_review', 'updated_at' => now()]);
                DB::table('seller_listings')->where('id', $listing->id)->update(['status' => 'in_review', 'reviewed_by' => $request->user()->id]);
                $this->revisions->audit($listing, 'catalog.review_started', [], ['submission_id' => $id]);
            }

            return ['data' => ['id' => $id, 'status' => 'in_review']];
        });
    }

    public function approve(Request $request, int $id): array
    {
        return $this->revisions->decision($request, $id, 'approved');
    }

    public function reject(Request $request, int $id): array
    {
        return $this->revisions->decision($request, $id, 'rejected');
    }

    public function changes(Request $request, int $id): array
    {
        return $this->revisions->decision($request, $id, 'changes_requested');
    }

    public function suspend(Request $request, int $id): array
    {
        $request->validate(['reason' => 'required|string|min:10|max:2000']);

        return DB::transaction(function () use ($request, $id) {
            $listing = DB::table('seller_listings')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($listing->status !== 'suspended') {
                DB::table('seller_listings')->where('id', $id)->update(['status' => 'suspended', 'lock_version' => $listing->lock_version + 1]);
                $this->revisions->audit($listing, 'catalog.suspended', ['status' => $listing->status], ['status' => 'suspended', 'reason' => strip_tags($request->reason)]);
                SyncBookSearch::dispatch($listing->book_id)->afterCommit();
            }

            return ['data' => ['status' => 'suspended']];
        });
    }
}
