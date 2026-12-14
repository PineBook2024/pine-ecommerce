<?php

namespace App\Modules\Pricing\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Pricing\Actions\ApprovePriceRevision;
use App\Modules\Pricing\Requests\ReviewPriceRequest;
use App\Modules\Pricing\Resources\PriceRevisionResource;
use App\Modules\Pricing\Services\PricingService;
use App\Shared\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AdminPriceReviewController extends Controller
{
    public function __construct(private PricingService $pricing) {}

    public function index(Request $r): array
    {
        $d = $r->validate(['status' => 'sometimes|in:draft,submitted,approved,rejected,scheduled,active,superseded,cancelled', 'currency' => 'sometimes|in:USD,CAD', 'seller_id' => 'sometimes|integer|min:1', 'page' => 'sometimes|integer|min:1']);
        $q = DB::table('price_revisions')->join('skus', 'skus.id', '=', 'price_revisions.sku_id')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('books', 'books.id', '=', 'seller_listings.book_id')->join('editions', 'editions.id', '=', 'skus.edition_id')->join('sellers', 'sellers.id', '=', 'price_revisions.seller_id')->select('price_revisions.*', 'books.title', 'editions.edition_format', 'sellers.display_name as seller_name');
        foreach (['status', 'currency', 'seller_id'] as $key) {
            if (isset($d[$key])) {
                $q->where('price_revisions.'.$key, $d[$key]);
            }
        }$p = $q->orderByDesc('price_revisions.id')->paginate(30);
        $rows = collect($p->items())->map(function ($row) {
            $sku = DB::table('skus')->find($row->sku_id);
            $row->policy_issues = $this->pricing->guardrails($sku, $row->currency, $row->proposed_amount);

            return $row;
        });

        return ['data' => PriceRevisionResource::collection($rows), 'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'total' => $p->total()]];
    }

    public function approve(ReviewPriceRequest $r, int $id): PriceRevisionResource
    {
        return new PriceRevisionResource(app(ApprovePriceRevision::class)->execute($r, $id, $r->validated()));
    }

    public function reject(ReviewPriceRequest $r, int $id): PriceRevisionResource
    {
        return new PriceRevisionResource($this->pricing->decide($r, $id, 'reject', $r->validated()));
    }

    public function policies(): array
    {
        return ['data' => DB::table('pricing_policies')->orderBy('id')->get()];
    }

    public function policy(Request $r, int $id): array
    {
        $d = $r->validate(['version' => 'required|integer|min:1', 'min_price' => ['nullable', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'max_price' => ['nullable', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'approval_required' => 'required|accepted', 'effective_from' => 'required|date', 'effective_to' => 'nullable|date|after:effective_from', 'reason' => 'required|string|min:5|max:2000']);

        return DB::transaction(function () use ($id, $d) {
            $p = DB::table('pricing_policies')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_unless($p->version === (int) $d['version'], 409, 'Policy is stale.');
            if (isset($d['min_price']) && Money::minor($d['min_price']) < 1) {
                abort(422, 'Minimum must be at least 0.01.');
            }
            if (isset($d['min_price'],$d['max_price']) && Money::minor($d['min_price']) > Money::minor($d['max_price'])) {
                abort(422, 'Minimum exceeds maximum.');
            }
            DB::table('pricing_policies')->where('id', $id)->update(['min_price' => $d['min_price'] ?? null, 'max_price' => $d['max_price'] ?? null, 'approval_required' => true, 'effective_from' => CarbonImmutable::parse($d['effective_from'])->utc(), 'effective_to' => isset($d['effective_to']) ? CarbonImmutable::parse($d['effective_to'])->utc() : null, 'version' => $p->version + 1, 'updated_at' => now()]);
            $this->pricing->audit('policy.updated', ['policy_id' => $id, 'before' => ['min' => $p->min_price, 'max' => $p->max_price], 'after' => ['min' => $d['min_price'] ?? null, 'max' => $d['max_price'] ?? null], 'reason' => $d['reason']]);

            return ['data' => DB::table('pricing_policies')->find($id)];
        });
    }

    public function audit(Request $r): array
    {
        $d = $r->validate(['sku_id' => 'sometimes|integer|min:1', 'event_type' => 'sometimes|string|max:80', 'page' => 'sometimes|integer|min:1']);
        $q = DB::table('pricing_audit_events');
        foreach (['sku_id', 'event_type'] as $key) {
            if (isset($d[$key])) {
                $q->where($key, $d[$key]);
            }
        }$p = $q->orderByDesc('id')->paginate(50);

        return ['data' => $p->items(), 'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'total' => $p->total()]];
    }
}
