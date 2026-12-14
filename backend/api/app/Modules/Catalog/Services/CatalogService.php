<?php

namespace App\Modules\Catalog\Services;

use App\Modules\Catalog\Models\Listing;
use App\Modules\Pricing\Services\PriceResolver;
use App\Modules\Pricing\Services\PricingService;
use App\Shared\Audit;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class CatalogService
{
    public function listing(Request $request, int $id, bool $lock = false): object
    {
        $query = Listing::query()->where('id', $id)->where('seller_id', $request->attributes->get('seller')->id);
        if ($lock) {
            $query->lockForUpdate();
        }

        $listing = $query->first() ?? abort(404);
        Gate::forUser($request->user())->authorize($request->isMethod('GET') ? 'view' : 'update', $listing);

        return $listing;
    }

    public function publicQuery(string $territory = 'US'): Builder
    {
        return DB::table('books')->where('books.status', 'published')->whereExists(function ($q) use ($territory) {
            $q->selectRaw('1')->from('seller_listings')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')
                ->join('skus', 'skus.listing_id', '=', 'seller_listings.id')->join('editions', 'editions.id', '=', 'skus.edition_id')
                ->join('rights_grants', function ($join) {
                    $join->on('rights_grants.seller_listing_id', '=', 'seller_listings.id')->on('rights_grants.edition_id', '=', 'editions.id');
                })
                ->whereColumn('seller_listings.book_id', 'books.id')->where('sellers.status', 'approved')
                ->whereNotIn('seller_listings.status', ['suspended', 'archived'])
                ->where(fn ($q) => $q->whereNotNull('seller_listings.active_revision_id')->orWhere(fn ($legacy) => $legacy->where('seller_listings.status', 'approved')->whereNull('books.created_by')))
                ->whereIn('editions.status', ['approved', 'published'])->where('skus.active', true)
                ->whereColumn('rights_grants.format_right', 'editions.edition_format')->where('rights_grants.territory', $territory)->where('rights_grants.status', 'accepted')->whereDate('valid_from', '<=', today())->where(fn ($q) => $q->whereNull('valid_until')->orWhereDate('valid_until', '>=', today()));
        });
    }

    public function editions(int $bookId, string $currency, string $territory = 'US'): array
    {
        return DB::table('skus')->join('editions', 'editions.id', '=', 'skus.edition_id')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')
            ->leftJoin('edition_prices', function ($join) use ($currency) {
                $join->on('edition_prices.sku_id', '=', 'skus.id')->where('edition_prices.active', true)->where('edition_prices.currency', $currency);
            })
            ->where('editions.book_id', $bookId)->where('sellers.status', 'approved')->whereNotIn('seller_listings.status', ['suspended', 'archived'])
            ->where(fn ($q) => $q->whereNotNull('seller_listings.active_revision_id')->orWhere('seller_listings.status', 'approved'))
            ->whereIn('editions.status', ['approved', 'published'])->where('skus.active', true)
            ->whereExists(fn ($q) => $q->selectRaw('1')->from('rights_grants')->whereColumn('seller_listing_id', 'seller_listings.id')->whereColumn('rights_grants.edition_id', 'editions.id')->whereColumn('format_right', 'editions.edition_format')->where('territory', $territory)->where('status', 'accepted')->whereDate('valid_from', '<=', today())->where(fn ($q) => $q->whereNull('valid_until')->orWhereDate('valid_until', '>=', today())))
            ->select('skus.id as sku_id', 'editions.id as edition_id', 'editions.edition_format', 'editions.isbn', 'editions.edition_label', 'editions.language', 'editions.status', 'editions.publication_date', 'editions.specifications as format_metadata', 'sellers.display_name as seller', 'edition_prices.amount', 'skus.fulfillment_method')->selectRaw('? as currency', [$currency])->orderBy('skus.id')->get()->map(function ($edition) use ($currency, $territory) {
                $edition->format_metadata = json_decode($edition->format_metadata ?? '{}', true);

                $price = app(PriceResolver::class)->resolve($edition->sku_id, $currency, $territory);
                $edition->amount = $price['effective_price'];
                $edition->pricing = $price;

                return $edition;
            })->all();
    }

    public function create(Request $request): object
    {
        $data = $request->validate(['title' => 'required|string|max:200', 'synopsis' => 'required|string|max:20000', 'language' => 'sometimes|string|max:10', 'author' => 'required|string|max:120', 'category_id' => 'nullable|exists:categories,id']);

        return DB::transaction(function () use ($request, $data) {
            $id = DB::table('books')->insertGetId(['title' => $data['title'], 'synopsis' => $data['synopsis'], 'language' => $data['language'] ?? 'en', 'slug' => Str::slug($data['title']).'-'.Str::lower(Str::random(8)), 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()]);
            $author = DB::table('authors')->insertGetId(['slug' => Str::slug($data['author']).'-'.Str::lower(Str::random(6)), 'name' => $data['author'], 'created_at' => now(), 'updated_at' => now()]);
            DB::table('book_contributors')->insert(['book_id' => $id, 'author_id' => $author, 'contributor_role' => 'author', 'sort_order' => 0]);
            if (! empty($data['category_id'])) {
                DB::table('book_categories')->insert(['book_id' => $id, 'category_id' => $data['category_id']]);
            }
            $listing = DB::table('seller_listings')->insertGetId(['seller_id' => $request->attributes->get('seller')->id, 'book_id' => $id, 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('catalog.created', 'listing:'.$listing);

            return DB::table('seller_listings')->where('id', $listing)->first();
        });
    }

    public function changePrice(Request $request, int $skuId): array
    {
        app(PricingService::class)->ownedSku($request, $skuId);
        $data = $request->validate(['currency' => 'required|in:USD,CAD', 'amount' => ['required', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'version' => 'required|integer|min:0', 'reason' => 'required|string|min:5|max:2000']);
        $service = app(PricingService::class);
        $revision = $service->create($request, $skuId, ['proposed_amount' => $data['amount'], ...$data]);
        $revision = $service->submit($request, $revision->id, $revision->version);

        return ['revision_id' => $revision->id, 'status' => $revision->status, 'amount' => $revision->proposed_amount, 'currency' => $revision->currency, 'version' => $revision->version];
    }

    public function validateSubmission(int $listingId): void
    {
        $listing = DB::table('seller_listings')->find($listingId) ?? abort(404);
        $service = app(RevisionService::class);
        $issues = $service->issues($service->snapshot($listing));
        if ($issues) {
            throw ValidationException::withMessages($issues);
        }
    }
}
