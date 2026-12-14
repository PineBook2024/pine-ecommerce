<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Catalog\Services\RevisionService;
use App\Modules\Checkout\Services\CheckoutService;
use App\Modules\Ledger\Services\LedgerService;
use App\Notifications\MarketplaceNotification;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class AdminController extends Controller
{
    public function __construct(private CatalogService $catalog, private LedgerService $ledger) {}

    public function dashboard(Request $r): array
    {
        $data = $r->validate(['currency' => 'sometimes|in:USD,CAD', 'from' => 'nullable|date', 'to' => 'nullable|date|after_or_equal:from']);
        $orders = DB::table('orders')->where('currency', $data['currency'] ?? 'USD');
        if (isset($data['from'])) {
            $orders->whereDate('created_at', '>=', $data['from']);
        }
        if (isset($data['to'])) {
            $orders->whereDate('created_at', '<=', $data['to']);
        }

        $checkouts = DB::table('checkout_sessions')->where('currency', $data['currency'] ?? 'USD')
            ->when(isset($data['from']), fn ($q) => $q->whereDate('created_at', '>=', $data['from']))
            ->when(isset($data['to']), fn ($q) => $q->whereDate('created_at', '<=', $data['to']));
        $checkoutCount = (clone $checkouts)->count();
        $convertedCheckouts = (clone $checkouts)->whereExists(fn ($q) => $q->selectRaw('1')->from('orders')->join('payments', 'payments.order_id', '=', 'orders.id')->whereColumn('orders.checkout_session_id', 'checkout_sessions.id')->whereNotNull('payments.captured_at'))->count();
        $podCount = DB::table('pod_orders')->count();
        $blockedPodCount = DB::table('pod_orders')->whereIn('status', ['blocked', 'failed'])->count();
        $overview = [
            'active_sellers' => DB::table('sellers')->where('status', 'approved')->count(),
            'active_editions' => DB::table('editions')->whereIn('status', ['approved', 'published'])->whereExists(fn ($q) => $q->selectRaw('1')->from('skus')->join('seller_listings', 'seller_listings.id', '=', 'skus.listing_id')->join('sellers', 'sellers.id', '=', 'seller_listings.seller_id')->whereColumn('skus.edition_id', 'editions.id')->where('skus.active', true)->where('seller_listings.status', 'approved')->where('sellers.status', 'approved'))->count(),
            'checkout_sessions' => $checkoutCount,
            'converted_checkouts' => $convertedCheckouts,
            'conversion_rate' => $checkoutCount ? round($convertedCheckouts / $checkoutCount * 100, 1) : null,
            'fulfillment_failure_rate' => $podCount ? round($blockedPodCount / $podCount * 100, 1) : null,
        ];

        return ['data' => [...$overview, 'currency' => $data['currency'] ?? 'USD', 'orders' => (clone $orders)->count(), 'gross' => Money::decimal((clone $orders)->whereExists(fn ($q) => $q->selectRaw('1')->from('payments')->whereColumn('payments.order_id', 'orders.id')->whereNotNull('payments.captured_at'))->get(['total'])->sum(fn ($o) => Money::minor((string) $o->total))), 'pending_sellers' => DB::table('sellers')->where('status', 'pending')->count(), 'pending_listings' => DB::table('seller_listings')->where('status', 'pending')->count(), 'pod_exceptions' => DB::table('pod_orders')->where('status', 'blocked')->count(), 'integrations' => ['payments' => 'disabled', 'pod' => 'disabled', 'mode' => app()->environment()]]];
    }

    public function sellers(): array
    {
        return ['data' => DB::table('sellers')->latest()->paginate(30)];
    }

    public function sellerDecision(Request $r, int $id): array
    {
        $data = $r->validate(['decision' => 'required|in:approved,rejected,suspended', 'feedback' => 'required|string|min:10|max:2000']);
        $controller = app(IdentityAccessController::class);
        if ($data['decision'] === 'suspended') {
            $r->merge(['reason' => $data['feedback']]);

            return $controller->suspend($r, $id);
        }
        $application = DB::table('seller_applications')->where('seller_id', $id)->first() ?? abort(404);
        $r->merge(['rejection_reason' => $data['feedback']]);

        return $data['decision'] === 'approved' ? $controller->approve($r, $application->id) : $controller->reject($r, $application->id);
    }

    public function pending(): array
    {
        return ['data' => DB::table('seller_listings')->join('books', 'books.id', '=', 'seller_listings.book_id')->where('seller_listings.status', 'pending')->select('seller_listings.*', 'books.title', 'books.synopsis')->orderBy('seller_listings.id')->paginate(30)];
    }

    public function listingDecision(Request $r, int $id): array
    {
        $data = $r->validate(['decision' => 'required|in:approved,returned,rejected', 'notes' => 'required|string|min:10|max:4000']);
        $submission = DB::table('book_submissions')->where('listing_id', $id)->orderByDesc('id')->first() ?? abort(404);
        $r->merge(['reason_code' => 'review']);

        return app(RevisionService::class)->decision($r, $submission->id, $data['decision'] === 'returned' ? 'changes_requested' : $data['decision']);
    }

    public function records(Request $r, string $resource): array
    {
        $map = ['orders' => 'orders', 'payments' => 'payments', 'payouts' => 'payouts', 'refunds' => 'refunds', 'reconciliations' => 'reconciliations', 'audit-events' => 'audit_events', 'pod-fulfillment' => 'pod_orders', 'catalog' => 'books', 'customers' => 'users', 'cms' => 'cms_pages', 'promotions' => 'coupons', 'commissions' => 'commission_rules', 'support' => 'support_tickets', 'ledger' => 'ledger_transactions'];
        abort_unless(isset($map[$resource]), 404);
        $financial = ['payments', 'payouts', 'refunds', 'reconciliations', 'commissions', 'ledger'];
        abort_if(in_array($resource, $financial, true) && ! $r->user()->can('finance.manage'), 403);
        abort_if($resource === 'audit-events' && ! $r->user()->can('access.manage'), 403);
        $query = DB::table($map[$resource]);
        if ($resource === 'customers') {
            $query->select('id', 'name', 'email', 'status', 'email_verified_at', 'created_at');
        }

        return ['data' => $query->orderByDesc('id')->paginate(30)];
    }

    public function refund(Request $r, int $id): array
    {
        app(CheckoutService::class)->sandboxOnly();
        $r->validate(['password' => 'required|string']);
        abort_unless(Hash::check($r->password, $r->user()->password), 403, 'Reauthentication required.');

        return DB::transaction(function () use ($id) {
            $refund = DB::table('refunds')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($refund->status === 'completed') {
                return ['data' => $refund];
            }
            abort_unless($refund->status === 'requested', 409);
            $order = DB::table('orders')->where('id', $refund->order_id)->lockForUpdate()->first();
            abort_unless($order->payment_status === 'paid', 409);
            foreach (DB::table('order_items')->where('order_id', $order->id)->get() as $item) {
                $transaction = DB::table('ledger_transactions')->where('reference', 'sale:item:'.$item->id)->first();
                if ($transaction) {
                    $this->ledger->reverse($transaction->id, 'refund:item:'.$item->id);
                }
                DB::table('refund_items')->insertOrIgnore(['refund_id' => $id, 'order_item_id' => $item->id, 'amount' => $item->item_total]);
                DB::table('order_items')->where('id', $item->id)->update(['refunded_amount' => $item->item_total, 'fulfillment_status' => 'revoked', 'updated_at' => now()]);
                DB::table('digital_entitlements')->where('order_item_id', $item->id)->update(['status' => 'revoked', 'revoked_at' => now()]);
                DB::table('pod_orders')->where('order_item_id', $item->id)->whereIn('status', ['blocked', 'pending'])->update(['status' => 'cancelled', 'updated_at' => now()]);
            }
            $shipping = DB::table('ledger_transactions')->where('reference', 'sale:shipping:'.$order->id)->first();
            if ($shipping) {
                $this->ledger->reverse($shipping->id, 'refund:shipping:'.$order->id);
            }
            DB::table('refunds')->where('id', $id)->update(['status' => 'completed', 'provider_reference' => 'sandbox:refund:'.$id, 'updated_at' => now()]);
            DB::table('payments')->where('id', $refund->payment_id)->update(['status' => 'refunded', 'updated_at' => now()]);
            DB::table('orders')->where('id', $order->id)->update(['payment_status' => 'refunded', 'status' => 'refunded', 'updated_at' => now()]);
            DB::table('order_status_history')->insert(['order_id' => $order->id, 'old_status' => $order->status, 'new_status' => 'refunded', 'actor_id' => auth()->id(), 'created_at' => now()]);
            User::find($order->customer_id)?->notify(new MarketplaceNotification('Refund completed', 'Your sandbox refund has been recorded.', '/account/orders/'.$order->id));
            Audit::record('refund.sandbox_completed', 'refund:'.$id);

            return ['data' => DB::table('refunds')->where('id', $id)->first()];
        });
    }

    public function payout(Request $r): array
    {
        // No automatic payouts until a hold/reserve policy and provider are approved.
        abort(503, 'Payout provider and reserve policy are not approved.');
    }

    public function cms(Request $r): array
    {
        $data = $r->validate(['slug' => 'required|alpha_dash|max:100', 'title' => 'required|string|max:200', 'content' => 'required|string|max:50000', 'status' => 'required|in:draft,published']);
        DB::table('cms_pages')->updateOrInsert(['slug' => $data['slug']], [...$data, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record('cms.saved', 'page:'.$data['slug']);

        return ['data' => DB::table('cms_pages')->where('slug', $data['slug'])->first()];
    }

    public function coupon(Request $r): array
    {
        $data = $r->validate(['code' => 'required|alpha_dash|max:50|unique:coupons', 'currency' => 'required|in:USD,CAD', 'amount' => 'required|regex:/^\d{1,8}(\.\d{1,2})?$/', 'max_redemptions' => 'required|integer|min:1|max:1000000', 'expires_at' => 'required|date|after:now']);
        $id = DB::table('coupons')->insertGetId([...$data, 'code' => strtoupper($data['code']), 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record('promotion.created', 'coupon:'.$id);

        return ['data' => DB::table('coupons')->where('id', $id)->first()];
    }

    public function access(Request $r, int $id): array
    {
        $data = $r->validate(['role' => 'required|in:customer,moderator,finance_admin,super_admin,content_editor,content_publisher,marketing_manager,analyst,security_admin', 'password' => 'required|string']);
        abort_unless(Hash::check($data['password'], $r->user()->password), 403);
        $user = User::findOrFail($id);
        abort_if($user->id === $r->user()->id, 409, 'Another administrator must manage your access.');
        $user->syncRoles([$data['role']]);
        $user->tokens()->delete();
        Audit::record('access.changed', 'user:'.$id, ['role' => $data['role']]);

        return ['data' => ['saved' => true]];
    }

    public function supportReply(Request $r, int $id): array
    {
        $data = $r->validate(['body' => 'required|string|max:10000', 'status' => 'required|in:open,waiting,closed']);
        abort_unless(DB::table('support_tickets')->where('id', $id)->exists(), 404);
        DB::transaction(function () use ($r, $id, $data) {
            DB::table('support_messages')->insert(['ticket_id' => $id, 'user_id' => $r->user()->id, 'body' => $data['body'], 'created_at' => now(), 'updated_at' => now()]);
            DB::table('support_tickets')->where('id', $id)->update(['status' => $data['status'], 'assigned_to' => $r->user()->id, 'updated_at' => now()]);
            Audit::record('support.replied', 'ticket:'.$id);
        });

        return ['data' => ['saved' => true]];
    }
}
