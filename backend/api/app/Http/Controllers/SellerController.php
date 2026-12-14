<?php

namespace App\Http\Controllers;

use App\Jobs\SyncBookSearch;
use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Ledger\Services\LedgerService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SellerController extends Controller
{
    public function __construct(private CatalogService $catalog, private LedgerService $ledger) {}

    public function applications(Request $r): array
    {
        return ['data' => DB::table('seller_applications')->join('sellers', 'sellers.id', '=', 'seller_applications.seller_id')->where('owner_user_id', $r->user()->id)->select('seller_applications.*', 'sellers.display_name', 'sellers.status')->get()];
    }

    public function apply(Request $r): array
    {
        $r->merge(['proposed_name' => $r->input('display_name'), 'entity_type' => $r->input('seller_type')]);

        return app(IdentityAccessController::class)->apply($r);
    }

    public function dashboard(Request $r): array
    {
        $id = $r->attributes->get('seller')->id;

        return ['data' => ['seller' => $r->attributes->get('seller'), 'listings' => DB::table('seller_listings')->where('seller_id', $id)->count(), 'order_items' => DB::table('order_items')->where('seller_id', $id)->count(), 'balances' => collect(['USD', 'CAD'])->map(fn ($currency) => ['currency' => $currency, 'pending' => Money::decimal($this->ledger->balance($id, $currency)), 'available' => '0.00', 'held' => '0.00', 'policy' => 'All funds pending until payout policy approval.'])]];
    }

    public function books(Request $r): array
    {
        return ['data' => DB::table('seller_listings')->join('books', 'books.id', '=', 'seller_listings.book_id')->where('seller_id', $r->attributes->get('seller')->id)->select('seller_listings.*', 'books.title', 'books.slug', 'books.synopsis')->orderByDesc('seller_listings.id')->paginate(30)];
    }

    public function create(Request $r): array
    {
        return ['data' => $this->catalog->create($r)];
    }

    public function show(Request $r, int $id): array
    {
        $listing = $this->catalog->listing($r, $id);
        $listing->book = DB::table('books')->where('id', $listing->book_id)->first();
        $listing->editions = DB::table('skus')->join('editions', 'editions.id', '=', 'skus.edition_id')->where('listing_id', $id)->select('skus.*', 'editions.edition_format', 'editions.isbn')->get()->map(function ($sku) {
            $sku->prices = DB::table('edition_prices')->where('sku_id', $sku->id)->where('active', true)->get();

            return $sku;
        });
        $listing->rights = DB::table('rights_grants')->where('seller_listing_id', $id)->get(['id', 'edition_id', 'territory', 'format_right', 'valid_from', 'valid_until']);
        $listing->files = DB::table('edition_files')->whereIn('edition_id', $listing->editions->pluck('edition_id'))->get(['id', 'edition_id', 'file_role', 'version', 'scanning_status', 'mime', 'size']);

        return ['data' => $listing];
    }

    public function update(Request $r, int $id): array
    {
        $data = $r->validate(['title' => 'sometimes|required|string|max:200', 'synopsis' => 'sometimes|required|string|max:20000', 'subtitle' => 'nullable|string|max:200']);

        return DB::transaction(function () use ($r, $id, $data) {
            $listing = $this->catalog->listing($r, $id, true);
            DB::table('books')->where('id', $listing->book_id)->update([...$data, 'status' => 'draft', 'updated_at' => now()]);
            DB::table('seller_listings')->where('id', $id)->update(['status' => 'draft', 'approved_at' => null, 'updated_at' => now()]);
            SyncBookSearch::dispatch($listing->book_id)->afterCommit();
            Audit::record('catalog.edited', 'listing:'.$id);

            return $this->show($r, $id);
        });
    }

    public function edition(Request $r): array
    {
        $data = $r->validate(['listing_id' => 'required|integer', 'edition_format' => 'required|in:epub,pdf,paperback,hardcover,audiobook', 'isbn' => ['nullable', 'regex:/^(\d{9}[\dXx]|\d{13})$/', 'unique:editions,isbn'], 'specifications' => 'nullable|array']);

        return DB::transaction(function () use ($r, $data) {
            $listing = $this->catalog->listing($r, $data['listing_id'], true);
            abort_unless(in_array($listing->status, ['draft', 'returned'], true), 409, 'Return the listing to draft before adding editions.');
            $edition = DB::table('editions')->insertGetId(['book_id' => $listing->book_id, 'edition_format' => $data['edition_format'], 'isbn' => $data['isbn'] ?? null, 'specifications' => json_encode($data['specifications'] ?? []), 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()]);
            $sku = DB::table('skus')->insertGetId(['listing_id' => $listing->id, 'edition_id' => $edition, 'sku_code' => 'BM-'.Str::upper(Str::random(16)), 'fulfillment_method' => in_array($data['edition_format'], ['paperback', 'hardcover']) ? 'pod' : 'digital', 'active' => true, 'price_version' => 0, 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('catalog.edition_added', 'sku:'.$sku);

            return ['data' => ['edition_id' => $edition, 'sku_id' => $sku, 'price_version' => 0]];
        });
    }

    public function rights(Request $r, int $id): array
    {
        $data = $r->validate(['edition_id' => 'required|integer', 'territory' => 'required|in:US,CA', 'valid_from' => 'required|date', 'valid_until' => 'nullable|date|after_or_equal:valid_from', 'evidence_file_id' => 'required|integer']);

        return DB::transaction(function () use ($r, $id, $data) {
            $listing = $this->catalog->listing($r, $id, true);
            $edition = DB::table('editions')->where('id', $data['edition_id'])->where('book_id', $listing->book_id)->first() ?? abort(404);
            $evidence = DB::table('edition_files')->where('id', $data['evidence_file_id'])->where('edition_id', $edition->id)->where('file_role', 'rights')->where('scanning_status', 'clean')->first() ?? abort(422, 'Upload scanned rights evidence for this edition first.');
            DB::table('rights_grants')->updateOrInsert(['seller_listing_id' => $id, 'edition_id' => $edition->id, 'territory' => $data['territory']], ['format_right' => $edition->edition_format, 'valid_from' => $data['valid_from'], 'valid_until' => $data['valid_until'] ?? null, 'evidence_key' => $evidence->private_storage_key, 'updated_at' => now(), 'created_at' => now()]);
            DB::table('seller_listings')->where('id', $id)->update(['status' => 'draft', 'approved_at' => null, 'updated_at' => now()]);
            DB::table('books')->where('id', $listing->book_id)->update(['status' => 'draft', 'updated_at' => now()]);
            SyncBookSearch::dispatch($listing->book_id)->afterCommit();
            Audit::record('rights.updated', 'listing:'.$id, ['territory' => $data['territory'], 'edition_id' => $edition->id]);

            return ['data' => ['saved' => true]];
        });
    }

    public function price(Request $r, int $id): array
    {
        return ['data' => $this->catalog->changePrice($r, $id)];
    }

    public function submit(Request $r, int $id): array
    {
        return DB::transaction(function () use ($r, $id) {
            $listing = $this->catalog->listing($r, $id, true);
            abort_unless(in_array($listing->status, ['draft', 'returned'], true), 409);
            $this->catalog->validateSubmission($id);
            DB::table('seller_listings')->where('id', $id)->update(['status' => 'pending', 'updated_at' => now()]);
            DB::table('book_submissions')->insert(['listing_id' => $id, 'decision' => 'pending', 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('catalog.submitted', 'listing:'.$id);

            return ['data' => ['status' => 'pending']];
        });
    }

    public function orders(Request $r): array
    {
        return ['data' => DB::table('order_items')->join('orders', 'orders.id', '=', 'order_items.order_id')->where('seller_id', $r->attributes->get('seller')->id)->select('order_items.*', 'orders.order_number', 'orders.currency', 'orders.payment_status')->orderByDesc('order_items.id')->paginate(30)];
    }

    public function payouts(Request $r): array
    {
        return ['data' => DB::table('payouts')->where('seller_id', $r->attributes->get('seller')->id)->latest()->paginate(30)];
    }
}
