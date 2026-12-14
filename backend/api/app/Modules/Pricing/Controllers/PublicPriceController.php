<?php

namespace App\Modules\Pricing\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Pricing\Actions\CalculateDisplayPrice;
use App\Modules\Pricing\Resources\PublicPriceResource;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicPriceController extends Controller
{
    public function __construct(private CalculateDisplayPrice $resolver) {}

    private function input(Request $r): array
    {
        return $r->validate(['currency' => 'required|in:USD,CAD', 'market' => 'sometimes|in:US,CA', 'coupon' => 'nullable|string|max:50']);
    }

    public function show(Request $r, int $sku): PublicPriceResource
    {
        $d = $this->input($r);

        return new PublicPriceResource($this->resolver->execute($sku, $d['currency'], $d['market'] ?? ($d['currency'] === 'CAD' ? 'CA' : 'US'), $d['coupon'] ?? null, $r->user('sanctum')?->id));
    }

    public function book(Request $r, string $slug): JsonResponse
    {
        $d = $this->input($r);
        $market = $d['market'] ?? ($d['currency'] === 'CAD' ? 'CA' : 'US');
        $catalog = app(CatalogService::class);
        $book = $catalog->publicQuery($market)->where('books.slug', $slug)->first() ?? abort(404);
        $prices = array_map(fn ($e) => $this->resolver->execute($e->sku_id, $d['currency'], $market, $d['coupon'] ?? null, $r->user('sanctum')?->id), $catalog->editions($book->id, $d['currency'], $market));

        return response()->json(['data' => $prices])->header('Cache-Control', 'no-store, private');
    }

    public function preview(Request $r): PublicPriceResource
    {
        $r->validate(['sku_id' => 'required|integer|min:1']);

        return $this->show($r, (int) $r->input('sku_id'));
    }
}
