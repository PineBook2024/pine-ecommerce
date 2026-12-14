<?php

namespace App\Modules\Orders\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Orders\Services\OrderService;
use App\Modules\Payments\Jobs\ProcessPaymentEvent;
use App\Modules\Payments\Services\PaymentService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class OrderController extends Controller
{
    private function seller(Request $r): ?int
    {
        return $r->is('api/v1/seller/*') ? $r->attributes->get('seller')->id : null;
    }

    public function index(Request $r): array
    {
        $d = $r->validate(['page' => 'sometimes|integer|min:1', 'status' => 'sometimes|string|max:40', 'currency' => 'sometimes|in:USD,CAD', 'q' => 'sometimes|string|max:100']);
        $q = DB::table('orders');
        $seller = $this->seller($r);
        if ($seller) {
            $q->whereExists(fn ($s) => $s->selectRaw('1')->from('order_items')->whereColumn('order_items.order_id', 'orders.id')->where('seller_id', $seller));
        } elseif (! $r->is('api/v1/admin/*')) {
            $q->where('customer_id', $r->user()->id);
        }foreach (['status', 'currency'] as $key) {
            if (isset($d[$key])) {
                $q->where($key, $d[$key]);
            }
        }if (isset($d['q'])) {
            $q->where('order_number', 'like', '%'.$d['q'].'%');
        }$p = $q->orderByDesc('id')->paginate(30);

        return ['data' => collect($p->items())->map(fn ($o) => app(OrderService::class)->detail($o->id, null, $seller)), 'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'total' => $p->total()]];
    }

    public function show(Request $r, int $id): array
    {
        return ['data' => app(OrderService::class)->detail($id, $r->is('api/v1/admin/*') || $this->seller($r) ? null : $r->user()->id, $this->seller($r))];
    }

    public function payments(Request $r): array
    {
        $d = $r->validate(['page' => 'sometimes|integer|min:1', 'status' => 'sometimes|string|max:40']);
        $p = DB::table('payments')->when(isset($d['status']), fn ($q) => $q->where('status', $d['status']))->orderByDesc('id')->paginate(30);

        return ['data' => $p->items(), 'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'total' => $p->total()]];
    }

    public function exceptions(Request $r): array
    {
        $r->validate(['page' => 'sometimes|integer|min:1']);

        return ['data' => ['sessions' => DB::table('checkout_sessions')->where(fn ($q) => $q->whereIn('status', ['exception', 'failed', 'expired'])->orWhere(fn ($p) => $p->where('status', 'payment_pending')->where('updated_at', '<', now()->subMinutes(5))))->orderByDesc('created_at')->limit(100)->get(['id', 'status', 'failure_code', 'expires_at', 'provider_reference']), 'events' => DB::table('payment_events')->whereIn('processing_status', ['failed', 'ignored'])->orderByDesc('id')->limit(100)->get(['id', 'event_id', 'event_type', 'processing_status', 'last_error', 'attempts']), 'attempts' => DB::table('payment_attempts')->where('status', 'unknown')->limit(100)->get()]];
    }

    public function reconcile(Request $r, int $id): array
    {
        $d = $r->validate(['reason' => 'required|string|min:10|max:2000']);
        Audit::record('payment.reconciliation_requested', 'payment:'.$id, ['reason' => $d['reason']]);

        return ['data' => app(PaymentService::class)->reconcile($id)];
    }

    public function retryEvent(Request $r, int $id): array
    {
        $r->validate(['reason' => 'required|string|min:10|max:2000']);
        $event = DB::table('payment_events')->find($id) ?? abort(404);
        abort_unless(in_array($event->processing_status, ['failed', 'ignored', 'received'], true), 409);
        DB::table('payment_events')->where('id', $id)->update(['processing_status' => 'received', 'last_error' => null]);
        ProcessPaymentEvent::dispatch($id);
        Audit::record('payment.event_retry', 'payment-event:'.$id, ['reason' => $r->input('reason')]);

        return ['data' => ['queued' => true]];
    }

    public function cancel(Request $r, int $id): array
    {
        $r->validate(['reason' => 'required|string|min:10|max:2000']);
        $o = DB::table('orders')->find($id) ?? abort(404);
        app(PaymentService::class)->cancel($o->checkout_session_id, $r->user()->id);
        Audit::record('order.cancelled', 'order:'.$id, ['reason' => $r->input('reason')]);

        return ['data' => app(OrderService::class)->detail($id)];
    }

    public function summary(Request $r): array
    {
        $items = DB::table('order_items')->join('orders', 'orders.id', '=', 'order_items.order_id')->where('seller_id', $this->seller($r))->get(['orders.currency', 'orders.payment_status', 'order_items.item_total', 'order_items.refunded_amount']);
        $data = [];
        foreach (['USD', 'CAD'] as $c) {
            $captured = 0;
            $pending = 0;
            $refunded = 0;
            foreach ($items->where('currency', $c) as $i) {
                if (in_array($i->payment_status, ['succeeded', 'partially_refunded', 'refunded', 'paid'], true)) {
                    $captured += Money::minor((string) $i->item_total);
                    $refunded += Money::minor((string) $i->refunded_amount);
                } else {
                    $pending += Money::minor((string) $i->item_total);
                }
            }$data[] = ['currency' => $c, 'captured_gross' => Money::decimal($captured), 'pending_gross' => Money::decimal($pending), 'refunded' => Money::decimal($refunded), 'notice' => 'Gross line totals; not commissions, seller earnings or payout balances.'];
        }

        return ['data' => $data];
    }

    public function export(Request $r): Response
    {
        $rows = DB::table('order_items')->join('orders', 'orders.id', '=', 'order_items.order_id')->where('seller_id', $this->seller($r))->orderByDesc('order_items.id')->limit(1000)->get(['orders.order_number', 'orders.currency', 'order_items.sku_id', 'order_items.quantity', 'order_items.item_total', 'order_items.refunded_amount', 'order_items.fulfillment_status']);
        $stream = fopen('php://temp', 'r+');
        fputcsv($stream, ['order_number', 'currency', 'sku_id', 'quantity', 'gross_line_total', 'refunded', 'status'], ',', '"', '');
        foreach ($rows as $row) {
            fputcsv($stream, array_values((array) $row), ',', '"', '');
        }rewind($stream);
        $csv = stream_get_contents($stream);
        fclose($stream);

        return response($csv, 200, ['Content-Type' => 'text/csv', 'Content-Disposition' => 'attachment; filename="seller-order-lines.csv"']);
    }

    public function settings(Request $r): array
    {
        if ($r->isMethod('PUT')) {
            $d = $r->validate(['version' => 'required|integer|min:1', 'max_items' => 'required|integer|between:1,50', 'quote_ttl_seconds' => 'required|integer|between:60,1800', 'max_total' => ['required', 'string', 'regex:/^\d{1,8}(\.\d{1,2})?$/D'], 'checkout_enabled' => 'required|boolean', 'reason' => 'required|string|min:10|max:2000']);
            DB::transaction(function () use ($d) {
                $old = DB::table('commerce_settings')->where('id', 1)->lockForUpdate()->first();
                abort_unless($old->version === (int) $d['version'], 409, 'Settings changed.');
                abort_unless(Money::minor($d['max_total']) > 0, 422);
                DB::table('commerce_settings')->where('id', 1)->update([...array_intersect_key($d, array_flip(['max_items', 'quote_ttl_seconds', 'max_total', 'checkout_enabled'])), 'version' => $old->version + 1, 'updated_at' => now()]);
                Audit::record('commerce.settings_changed', 'commerce-settings:1', ['reason' => $d['reason'], 'version' => $old->version + 1]);
            });
        }

        return ['data' => [...(array) DB::table('commerce_settings')->find(1), 'live_enabled' => false, 'native_digital_enabled' => false, 'provider' => 'stripe_sandbox']];
    }
}
