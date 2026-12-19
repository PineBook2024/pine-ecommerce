<?php

namespace App\Http\Controllers;

use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Catalog\Services\RevisionService;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CatalogController extends Controller
{
    public function __construct(private CatalogService $catalog) {}

    public function index(Request $request): array
    {
        $data = $request->validate(['q' => 'nullable|string|max:200', 'territory' => 'sometimes|in:US,CA', 'author' => 'nullable|string|max:120', 'language' => 'sometimes|in:en,fr,es,de,it,pt,ur,ar,hi,zh,ja', 'category' => 'nullable|string|max:100', 'currency' => 'sometimes|in:USD,CAD', 'cursor' => 'nullable|integer|min:0', 'limit' => 'sometimes|integer|min:1|max:48', 'sort' => 'sometimes|in:newest,oldest', 'format' => 'sometimes|in:epub,pdf,paperback,hardcover,audiobook']);
        $query = $this->catalog->publicQuery($data['territory'] ?? 'US');
        if (! empty($data['language'])) {
            $query->where('books.language', $data['language']);
        }
        if (! empty($data['author'])) {
            $query->whereExists(fn ($q) => $q->selectRaw('1')->from('book_contributors')->join('authors', 'authors.id', '=', 'book_contributors.author_id')->whereColumn('book_id', 'books.id')->where('authors.slug', $data['author']));
        }
        if (! empty($data['q'])) {
            $indexedIds = null;
            if (config('marketplace.meili_enabled')) {
                try {
                    $search = Http::baseUrl(config('marketplace.meili_url'))->withToken(config('marketplace.meili_key'))->timeout(2)->post('/indexes/books/search', ['q' => $data['q'], 'limit' => 1000]);
                    if ($search->successful() && is_array($search->json('hits'))) {
                        $indexedIds = array_column($search->json('hits'), 'id');
                    }
                } catch (\Throwable) {
                }
            }
            if ($indexedIds !== null) {
                $query->whereIn('books.id', $indexedIds);
            } else {
                $term = '%'.str_replace(['%', '_'], ['\%', '\_'], $data['q']).'%';
                $query->where(function ($q) use ($term) {
                    $q->whereRaw('LOWER(title) LIKE LOWER(?)', [$term])->orWhereRaw('LOWER(synopsis) LIKE LOWER(?)', [$term])
                        ->orWhereExists(fn ($a) => $a->selectRaw('1')->from('book_contributors')->join('authors', 'authors.id', '=', 'book_contributors.author_id')->whereColumn('book_id', 'books.id')->whereRaw('LOWER(authors.name) LIKE LOWER(?)', [$term]))
                        ->orWhereExists(fn ($e) => $e->selectRaw('1')->from('editions')->whereColumn('book_id', 'books.id')->whereIn('editions.status', ['approved', 'published'])->where('isbn', 'like', $term));
                });
            }
        }
        if (! empty($data['category'])) {
            $query->whereExists(fn ($q) => $q->selectRaw('1')->from('book_categories')->join('categories', 'categories.id', '=', 'book_categories.category_id')->whereColumn('book_id', 'books.id')->where('categories.slug', $data['category'])->where('categories.active', true)->whereNull('categories.deleted_at'));
        }
        if (! empty($data['format'])) {
            $query->whereExists(fn ($q) => $q->selectRaw('1')->from('editions')->join('skus', 'skus.edition_id', '=', 'editions.id')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')->whereColumn('editions.book_id', 'books.id')->where('editions.edition_format', $data['format'])->where('skus.active', true)->whereNotIn('seller_listings.status', ['suspended', 'archived'])->where(fn ($q) => $q->whereNotNull('seller_listings.active_revision_id')->orWhere('seller_listings.status', 'approved'))->whereIn('editions.status', ['approved', 'published'])->where('sellers.status', 'approved')->whereExists(fn ($r) => $r->selectRaw('1')->from('rights_grants')->whereColumn('seller_listing_id', 'seller_listings.id')->whereColumn('rights_grants.edition_id', 'editions.id')->where('territory', $data['territory'] ?? 'US')->where('status', 'accepted')->whereDate('valid_from', '<=', today())->where(fn ($q) => $q->whereNull('valid_until')->orWhereDate('valid_until', '>=', today()))));
        }
        $oldest = ($data['sort'] ?? 'newest') === 'oldest';
        if (! empty($data['cursor'])) {
            $query->where('books.id', $oldest ? '>' : '<', $data['cursor']);
        }
        $limit = (int) ($data['limit'] ?? 24);
        $rows = $query->orderBy('books.id', $oldest ? 'asc' : 'desc')->limit($limit + 1)->get();
        $more = $rows->count() > $limit;
        $rows = $rows->take($limit);
        $books = $rows->map(fn ($book) => $this->enrich($book, $data['currency'] ?? 'USD', $data['territory'] ?? 'US'));

        return ['data' => $books->values(), 'meta' => ['next_cursor' => $more ? $rows->last()->id : null]];
    }

    private function enrich(object $book, string $currency, string $territory = 'US'): object
    {
        $book = (object) array_intersect_key((array) $book, array_flip(['id', 'title', 'subtitle', 'synopsis', 'slug', 'language', 'status', 'cover_url', 'published_on', 'publisher_id']));
        $snapshot = app(RevisionService::class)->publicSnapshot($book->id);
        if ($snapshot) {
            foreach (['title', 'subtitle', 'synopsis', 'language'] as $field) {
                $book->$field = $snapshot['book'][$field] ?? null;
            }
        }
        $cover = $snapshot ? DB::table('edition_files')->whereIn('id', $snapshot['file_ids'])->where('file_role', 'cover')->where('scanning_status', 'clean')->whereNotNull('cover_derivative_key')->orderByDesc('id')->first(['alt_text']) : null;
        if (! $cover) {
            $book->cover_url = null;
        }
        $book->cover_alt_text = $cover?->alt_text;
        $book->images = $snapshot ? $this->galleryFiles($snapshot)->map(fn ($file) => ['id' => $file->id, 'url' => rtrim(config('app.url'), '/').'/api/v1/books/'.$book->id.'/images/'.$file->id, 'alt_text' => $file->alt_text])->values()->all() : [];
        $book->authors = DB::table('authors')->join('book_contributors', 'authors.id', '=', 'book_contributors.author_id')->where('book_id', $book->id)->orderBy('sort_order')->get(['authors.id', 'name', 'slug', 'book_contributors.contributor_role as role']);
        $book->editions = $this->catalog->editions($book->id, $currency, $territory);

        return $book;
    }

    public function show(Request $request, string $slug): array
    {
        $request->validate(['currency' => 'sometimes|in:USD,CAD', 'territory' => 'sometimes|in:US,CA']);
        $book = $this->catalog->publicQuery($request->query('territory', 'US'))->where('slug', $slug)->first() ?? abort(404);
        $book = $this->enrich($book, $request->query('currency', 'USD'), $request->query('territory', 'US'));
        $book->reviews = DB::table('reviews')->where('book_id', $book->id)->where('moderation_status', 'approved')->select('stars', 'review', 'created_at')->latest()->limit(20)->get();

        return ['data' => $book];
    }

    public function editions(Request $request, string $slug): array
    {
        $request->validate(['currency' => 'sometimes|in:USD,CAD']);
        $book = $this->catalog->publicQuery($request->query('territory', 'US'))->where(fn ($q) => ctype_digit($slug) ? $q->where('books.id', (int) $slug) : $q->where('books.slug', $slug))->first() ?? abort(404);

        return ['data' => $this->catalog->editions($book->id, $request->query('currency', 'USD'), $request->query('territory', 'US'))];
    }

    public function categories(Request $request): array
    {
        $request->validate(['home' => 'sometimes|boolean']);

        return ['data' => DB::table('categories')->where('active', true)->whereNull('deleted_at')->when($request->boolean('home'), fn ($query) => $query->where('show_on_home', true))->orderBy('sort_order')->orderBy('id')->get()->map(fn ($category) => CategoryController::present($category))];
    }

    public function cover(int $id): StreamedResponse
    {
        abort_unless($this->catalog->publicQuery()->where('books.id', $id)->exists(), 404);
        $snapshot = app(RevisionService::class)->publicSnapshot($id);
        abort_unless($snapshot, 404);
        $file = DB::table('edition_files')->whereIn('id', $snapshot['file_ids'])->where('file_role', 'cover')->where('scanning_status', 'clean')->whereNotNull('cover_derivative_key')->orderByDesc('id')->first() ?? abort(404);

        return Storage::disk(config('marketplace.private_disk'))->response($file->cover_derivative_key, null, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    private function galleryFiles(array $snapshot): Collection
    {
        $editions = array_column(array_filter($snapshot['editions'], fn ($edition) => ($edition['status'] ?? '') === 'approved'), 'id');

        return DB::table('edition_files')->whereIn('id', $snapshot['file_ids'])->whereIn('edition_id', $editions)->where('file_role', 'gallery')->where('scanning_status', 'clean')->where('validation_status', 'validated')->whereNotNull('cover_derivative_key')->orderBy('id')->get(['id', 'alt_text', 'cover_derivative_key']);
    }

    public function image(int $id, int $fileId): StreamedResponse
    {
        abort_unless($this->catalog->publicQuery()->where('books.id', $id)->exists(), 404);
        $snapshot = app(RevisionService::class)->publicSnapshot($id);
        abort_unless($snapshot, 404);
        $file = $this->galleryFiles($snapshot)->firstWhere('id', $fileId) ?? abort(404);

        return Storage::disk(config('marketplace.private_disk'))->response($file->cover_derivative_key, null, ['Content-Type' => 'image/jpeg', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function person(string $type, string $slug): array
    {
        abort_unless(in_array($type, ['authors', 'publishers'], true), 404);
        $person = DB::table($type)->where('slug', $slug)->first() ?? abort(404);
        $books = $this->catalog->publicQuery();
        if ($type === 'authors') {
            $books->whereExists(fn ($q) => $q->selectRaw('1')->from('book_contributors')->whereColumn('book_id', 'books.id')->where('author_id', $person->id));
        } else {
            $books->where('publisher_id', $person->id);
        }

        return ['data' => ['profile' => $person, 'books' => $books->orderByDesc('id')->limit(48)->get()->map(fn ($b) => $this->enrich($b, 'USD'))]];
    }

    public function collection(Request $request, string $slug): array
    {
        $data = $request->validate(['currency' => 'sometimes|in:USD,CAD', 'territory' => 'sometimes|in:US,CA']);
        $currency = $data['currency'] ?? 'USD';
        $territory = $data['territory'] ?? 'US';
        $collection = DB::table('featured_collections')->where('slug', $slug)->where('published', true)->first() ?? abort(404);

        return ['data' => ['collection' => $collection, 'books' => $this->catalog->publicQuery($territory)->join('collection_books', 'book_id', '=', 'books.id')->where('collection_id', $collection->id)->orderBy('sort_order')->select('books.*')->get()->map(fn ($b) => $this->enrich($b, $currency, $territory))]];
    }

    public function page(string $slug): array
    {
        return ['data' => DB::table('cms_pages')->where('slug', $slug)->where('status', 'published')->first() ?? abort(404)];
    }
}
