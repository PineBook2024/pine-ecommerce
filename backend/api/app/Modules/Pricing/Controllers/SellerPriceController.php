<?php

namespace App\Modules\Pricing\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Pricing\Actions\SubmitPriceRevision;
use App\Modules\Pricing\Requests\CreatePriceRevisionRequest;
use App\Modules\Pricing\Requests\SubmitRevisionRequest;
use App\Modules\Pricing\Resources\PriceRevisionResource;
use App\Modules\Pricing\Services\PricingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class SellerPriceController extends Controller
{
    public function __construct(private PricingService $pricing) {}

    public function skus(Request $r): array
    {
        $r->validate(['page' => 'sometimes|integer|min:1', 'book_id' => 'sometimes|integer|min:1']);
        $rows = DB::table('skus')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('editions', 'editions.id', '=', 'skus.edition_id')->join('books', 'books.id', '=', 'seller_listings.book_id')->where('seller_id', $r->attributes->get('seller')->id)->when($r->has('book_id'), fn ($q) => $q->where('books.id', $r->integer('book_id')))->select('skus.id as sku_id', 'skus.price_version as version', 'editions.edition_format', 'books.id as book_id', 'books.title', 'seller_listings.status as listing_status')->orderByDesc('skus.id')->paginate(30);

        return ['data' => $rows->items(), 'meta' => ['current_page' => $rows->currentPage(), 'last_page' => $rows->lastPage(), 'total' => $rows->total()]];
    }

    public function prices(Request $r, int $sku): array
    {
        $row = $this->pricing->ownedSku($r, $sku);

        return ['data' => ['sku_id' => $sku, 'version' => $row->price_version, 'prices' => DB::table('edition_prices')->where('sku_id', $sku)->orderByDesc('id')->get(), 'revisions' => PriceRevisionResource::collection(DB::table('price_revisions')->where('sku_id', $sku)->orderByDesc('id')->limit(100)->get()), 'history' => DB::table('price_history')->where('sku_id', $sku)->orderByDesc('id')->limit(100)->get(), 'policies' => DB::table('pricing_policies')->where(fn ($q) => $q->whereNull('seller_id')->orWhere('seller_id', $r->attributes->get('seller')->id))->get()]];
    }

    public function create(CreatePriceRevisionRequest $r, int $sku): PriceRevisionResource
    {
        return new PriceRevisionResource($this->pricing->create($r, $sku, $r->validated()));
    }

    public function update(CreatePriceRevisionRequest $r, int $id): PriceRevisionResource
    {
        return new PriceRevisionResource($this->pricing->edit($r, $id, $r->validated()));
    }

    public function submit(SubmitRevisionRequest $r, int $id): PriceRevisionResource
    {
        return new PriceRevisionResource(app(SubmitPriceRevision::class)->execute($r, $id, $r->integer('version')));
    }

    public function history(Request $r): array
    {
        $d = $r->validate(['status' => 'sometimes|in:draft,submitted,approved,rejected,scheduled,active,superseded,cancelled', 'currency' => 'sometimes|in:USD,CAD', 'sku_id' => 'sometimes|integer|min:1', 'page' => 'sometimes|integer|min:1']);
        $q = DB::table('price_revisions')->where('seller_id', $r->attributes->get('seller')->id);
        foreach (['status', 'currency', 'sku_id'] as $key) {
            if (isset($d[$key])) {
                $q->where($key, $d[$key]);
            }
        }$p = $q->orderByDesc('id')->paginate(30);

        return ['data' => PriceRevisionResource::collection(collect($p->items())), 'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'total' => $p->total()]];
    }
}
