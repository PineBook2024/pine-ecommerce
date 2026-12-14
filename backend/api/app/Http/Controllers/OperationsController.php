<?php

namespace App\Http\Controllers;

use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class OperationsController extends Controller
{
    public function customer(int $id): array
    {
        return ['data' => DB::table('users')->where('id', $id)->first(['id', 'name', 'email', 'status', 'email_verified_at', 'created_at']) ?? abort(404)];
    }

    public function sellerOrder(Request $r, int $id): array
    {
        $items = DB::table('order_items')->where('order_id', $id)->where('seller_id', $r->attributes->get('seller')->id)->get();
        abort_if($items->isEmpty(), 404);
        $order = DB::table('orders')->where('id', $id)->first(['id', 'order_number', 'currency', 'status', 'payment_status']);
        $order->items = $items;
        $order->shipments = DB::table('shipments')->whereIn('order_item_id', $items->pluck('id'))->get();

        return ['data' => $order];
    }

    public function listing(int $id): array
    {
        $listing = DB::table('seller_listings')->where('id', $id)->first() ?? abort(404);
        $listing->book = DB::table('books')->where('id', $listing->book_id)->first();
        $listing->editions = DB::table('editions')->where('book_id', $listing->book_id)->get();
        $listing->rights = DB::table('rights_grants')->where('seller_listing_id', $id)->get(['edition_id', 'territory', 'format_right', 'valid_from', 'valid_until']);
        $listing->files = DB::table('edition_files')->whereIn('edition_id', $listing->editions->pluck('id'))->get(['id', 'edition_id', 'file_role', 'version', 'scanning_status', 'mime', 'size']);

        return ['data' => $listing];
    }

    public function file(int $id): StreamedResponse
    {
        $file = DB::table('edition_files')->where('id', $id)->where('scanning_status', 'clean')->first() ?? abort(404);
        Audit::record('moderation.file_reviewed', 'file:'.$id);

        return Storage::disk(config('marketplace.private_disk'))->download($file->private_storage_key, 'review-file', ['Content-Type' => $file->mime, 'Cache-Control' => 'private, no-store']);
    }

    public function analytics(Request $r): array
    {
        $data = $r->validate(['currency' => 'sometimes|in:USD,CAD', 'from' => 'nullable|date', 'to' => 'nullable|date|after_or_equal:from']);
        $currency = $data['currency'] ?? 'USD';
        $query = DB::table('order_items')->join('orders', 'orders.id', '=', 'order_items.order_id')->where('orders.currency', $currency)->whereExists(fn ($q) => $q->selectRaw('1')->from('payments')->whereColumn('payments.order_id', 'orders.id')->whereNotNull('payments.captured_at'));
        if ($seller = $r->attributes->get('seller')) {
            $query->where('order_items.seller_id', $seller->id);
        }
        $query->whereDate('orders.created_at', '>=', $data['from'] ?? today()->subDays(29))->whereDate('orders.created_at', '<=', $data['to'] ?? today());

        return ['data' => ['currency' => $currency, 'daily' => $query->selectRaw('DATE(orders.created_at) as day, COUNT(DISTINCT order_items.order_id) as orders, SUM(order_items.item_total) as gross')->groupByRaw('DATE(orders.created_at)')->orderBy('day')->get()]];
    }

    public function commission(Request $r): array
    {
        $data = $r->validate(['seller_id' => 'nullable|integer|exists:sellers,id', 'format' => 'nullable|in:epub,pdf,paperback,hardcover,audiobook', 'rate_bps' => 'required|integer|min:0|max:10000', 'effective_from' => 'required|date|after_or_equal:today']);
        $id = DB::table('commission_rules')->insertGetId([...$data, 'basis' => 'item_subtotal', 'created_at' => now(), 'updated_at' => now()]);
        Audit::record('commission.created', 'commission:'.$id, ['rate_bps' => $data['rate_bps']]);

        return ['data' => DB::table('commission_rules')->where('id', $id)->first()];
    }

    public function reconcile(Request $r): array
    {
        $data = $r->validate(['provider' => 'required|in:sandbox', 'period' => 'required|date', 'currency' => 'required|in:USD,CAD', 'statement_net' => 'required|regex:/^-?\d{1,10}(\.\d{1,2})?$/']);
        $captured = DB::table('payments')->where('provider', $data['provider'])->where('currency', $data['currency'])->whereDate('created_at', $data['period'])->get()->sum(fn ($p) => Money::minor((string) $p->amount));
        $refunded = DB::table('refunds')->where('status', 'completed')->where('currency', $data['currency'])->whereDate('updated_at', $data['period'])->get()->sum(fn ($p) => Money::minor((string) $p->amount));
        $negative = str_starts_with($data['statement_net'], '-');
        $statement = Money::minor(ltrim($data['statement_net'], '-')) * ($negative ? -1 : 1);
        $variance = $statement - ($captured - $refunded);

        return DB::transaction(function () use ($data, $variance, $captured, $refunded, $statement) {
            $existing = DB::table('reconciliations')->where('provider', $data['provider'])->where('period', $data['period'])->where('currency', $data['currency'])->first();
            abort_if($existing, 409, 'This provider period was already reconciled.');
            $id = DB::table('reconciliations')->insertGetId(['provider' => $data['provider'], 'period' => $data['period'], 'currency' => $data['currency'], 'variance' => Money::decimal($variance), 'status' => $variance === 0 ? 'matched' : 'variance', 'notes' => json_encode(['captured' => Money::decimal($captured), 'refunded' => Money::decimal($refunded), 'statement_net' => Money::decimal($statement)]), 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('finance.reconciled', 'reconciliation:'.$id, ['variance' => Money::decimal($variance), 'currency' => $data['currency']]);

            return ['data' => DB::table('reconciliations')->where('id', $id)->first()];
        });
    }

    public function collection(Request $r): array
    {
        $data = $r->validate(['slug' => 'required|alpha_dash|max:100|unique:featured_collections', 'title' => 'required|string|max:200', 'description' => 'nullable|string|max:2000', 'book_ids' => 'required|array|max:100', 'book_ids.*' => 'required|integer|exists:books,id', 'published' => 'required|boolean']);

        abort_if($data['published'] && ! request()->user()->can('cms.publish'), 403);

        return DB::transaction(function () use ($data) {
            $id = DB::table('featured_collections')->insertGetId(['slug' => $data['slug'], 'title' => $data['title'], 'description' => $data['description'] ?? null, 'published' => $data['published'], 'created_at' => now(), 'updated_at' => now()]);
            foreach (array_unique($data['book_ids']) as $order => $book) {
                DB::table('collection_books')->insert(['collection_id' => $id, 'book_id' => $book, 'sort_order' => $order]);
            }
            Audit::record('collection.created', 'collection:'.$id);

            return ['data' => ['id' => $id]];
        });
    }

    public function banner(Request $r): array
    {
        $data = $r->validate(['title' => 'required|string|max:200', 'image_url' => 'required|url:https|max:500', 'href' => 'required|regex:#^/(?!/)[a-zA-Z0-9/\-_]*$#', 'starts_at' => 'required|date', 'ends_at' => 'nullable|date|after:starts_at', 'status' => 'required|in:draft,published']);
        abort_if($data['status'] === 'published' && ! $r->user()->can('cms.publish'), 403);
        $id = DB::table('banners')->insertGetId($data);
        Audit::record('banner.created', 'banner:'.$id);

        return ['data' => ['id' => $id]];
    }

    public function home(): array
    {
        return ['data' => ['banners' => DB::table('banners')->where('status', 'published')->where('starts_at', '<=', now())->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', now()))->get(), 'collections' => DB::table('featured_collections')->where('published', true)->get()]];
    }

    public function review(Request $r, int $id): array
    {
        $data = $r->validate(['stars' => 'required|integer|min:1|max:5', 'review' => 'required|string|min:10|max:3000']);
        abort_unless(DB::table('order_items')->join('orders', 'orders.id', '=', 'order_items.order_id')->join('editions', 'editions.id', '=', 'order_items.edition_id')->where('orders.customer_id', $r->user()->id)->where('orders.payment_status', 'paid')->where('editions.book_id', $id)->exists(), 403, 'Only verified purchasers can review this title.');
        DB::table('reviews')->updateOrInsert(['book_id' => $id, 'customer_id' => $r->user()->id], [...$data, 'moderation_status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);

        return ['data' => ['status' => 'pending']];
    }

    public function moderateReview(Request $r, int $id): array
    {
        $data = $r->validate(['moderation_status' => 'required|in:approved,rejected']);
        abort_unless(DB::table('reviews')->where('id', $id)->exists(), 404);
        DB::table('reviews')->where('id', $id)->update([...$data, 'updated_at' => now()]);
        Audit::record('review.moderated', 'review:'.$id, $data);

        return ['data' => ['saved' => true]];
    }

    public function ticket(Request $r, int $id): array
    {
        $query = DB::table('support_tickets')->where('id', $id);
        if (! $r->user()->can('support.manage') || ! $r->user()->two_factor_confirmed_at || ! $r->user()->tokenCan('mfa')) {
            $query->where('user_id', $r->user()->id);
        }
        $ticket = $query->first() ?? abort(404);
        $ticket->messages = DB::table('support_messages')->where('ticket_id', $id)->orderBy('id')->get(['id', 'body', 'created_at', 'user_id']);
        if ($r->isMethod('POST')) {
            $data = $r->validate(['body' => 'required|string|max:10000']);
            DB::table('support_messages')->insert(['ticket_id' => $id, 'user_id' => $r->user()->id, 'body' => $data['body'], 'created_at' => now(), 'updated_at' => now()]);
            DB::table('support_tickets')->where('id', $id)->update(['status' => 'open', 'updated_at' => now()]);
        }

        return ['data' => $ticket];
    }

    public function readNotification(Request $r, string $id): array
    {
        $notification = $r->user()->notifications()->where('id', $id)->firstOrFail();
        $notification->markAsRead();

        return ['data' => ['saved' => true]];
    }
}
