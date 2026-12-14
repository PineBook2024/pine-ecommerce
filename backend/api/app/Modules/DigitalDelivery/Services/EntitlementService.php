<?php

namespace App\Modules\DigitalDelivery\Services;

use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class EntitlementService
{
    public function market(object $order): string
    {
        $s = DB::table('checkout_sessions')->find($order->checkout_session_id);
        if ($s?->market) {
            return $s->market;
        }
        $v = json_decode($s?->totals_snapshot ?? '{}', true);

        return $v['country'] ?? $v['market'] ?? '';
    }

    public function paid(object $order): bool
    {
        $p = DB::table('payments')->where('order_id', $order->id)->first();

        return $p && in_array($p->status, ['succeeded', 'partially_refunded', 'paid'], true) && in_array($order->payment_status, ['succeeded', 'partially_refunded', 'paid'], true) && ! in_array($order->status, ['exception', 'cancelled'], true) && ! $p->failure_code && ($p->provider !== 'stripe' || ($p->captured_at && DB::table('financial_events')->where('payment_id', $p->id)->where('event_type', 'payment.captured')->exists()));
    }

    public function rights(object $item, object $order): bool
    {
        $sku = DB::table('skus')->find($item->sku_id);
        $edition = DB::table('editions')->find($item->edition_id);
        $listing = $sku ? DB::table('seller_listings')->find($sku->listing_id) : null;

        return $sku && $edition && $listing && $sku->edition_id === $item->edition_id && $listing->seller_id === $item->seller_id && in_array($edition->status, ['approved', 'published'], true) && ! in_array($listing->status, ['suspended', 'archived'], true) && DB::table('sellers')->where('id', $item->seller_id)->where('status', 'approved')->exists() && DB::table('books')->where('id', $edition->book_id)->where('status', 'published')->exists() && DB::table('rights_grants')->where('seller_listing_id', $listing->id)->where('edition_id', $item->edition_id)->where('format_right', $edition->edition_format)->where('territory', $this->market($order))->where('status', 'accepted')->whereDate('valid_from', '<=', today())->where(fn ($q) => $q->whereNull('valid_until')->orWhereDate('valid_until', '>=', today()))->exists();
    }

    public function grant(object $item, object $order): void
    {
        $existing = DB::table('digital_entitlements')->where('order_item_id', $item->id)->first();
        abort_if($existing && $existing->status !== 'active', 409, 'Revoked entitlements cannot be reissued automatically.');
        abort_unless($this->paid($order) && $this->rights($item, $order) && Money::minor((string) $item->refunded_amount) === 0, 409, 'Paid state, rights or refund policy blocks access.');
        $snapshot = json_decode($item->snapshot, true);
        $version = isset($snapshot['file_version_id']) ? DB::table('edition_file_versions')->find($snapshot['file_version_id']) : null;
        abort_unless($version && $version->edition_id === $item->edition_id && app(FileVersionService::class)->usable($version), 409, 'Approved purchase file version is unavailable.');
        $new = DB::table('digital_entitlements')->insertOrIgnore(['customer_id' => $order->customer_id, 'order_item_id' => $item->id, 'edition_id' => $item->edition_id, 'file_version_id' => $version->id, 'status' => 'active', 'granted_at' => now(), 'grant_source' => 'verified_payment:phase6-v1']);
        DB::table('order_items')->where('id', $item->id)->update(['fulfillment_status' => 'digital_available', 'updated_at' => now()]);
        if ($new) {
            Audit::record('entitlement.granted', 'order_item:'.$item->id, ['file_version_id' => $version->id]);
        }
    }

    public function access(int $user, int $id): array
    {
        $e = DB::table('digital_entitlements')->where('id', $id)->where('customer_id', $user)->where('status', 'active')->first() ?? abort(404);
        $item = DB::table('order_items')->find($e->order_item_id) ?? abort(404);
        $order = DB::table('orders')->find($item->order_id) ?? abort(404);
        abort_unless($order->customer_id === $user && $e->edition_id === $item->edition_id && $this->paid($order) && $this->rights($item, $order) && Money::minor((string) $item->refunded_amount) === 0, 403, 'Access is held by payment, refund, territory or rights policy.');
        if (! $e->file_version_id && $e->grant_source === 'historical') {
            $v = app(FileVersionService::class)->current($item->sku_id);
            abort_unless($v, 409, 'Historical file requires review.');
            DB::table('digital_entitlements')->where('id', $id)->whereNull('file_version_id')->update(['file_version_id' => $v->id]);
            $e = DB::table('digital_entitlements')->find($id);
        }
        $v = DB::table('edition_file_versions')->find($e->file_version_id) ?? abort(409, 'File version requires review.');
        abort_unless($v->edition_id === $e->edition_id && app(FileVersionService::class)->usable($v), 403, 'File version revoked or quarantined.');

        return [$e, $v, $item, $order];
    }

    public function revokeOrder(int $orderId, string $reason, ?array $items = null): void
    {
        $ids = DB::table('order_items')->where('order_id', $orderId)->when($items !== null, fn ($q) => $q->whereIn('id', $items))->pluck('id');
        DB::table('digital_entitlements')->whereIn('order_item_id', $ids)->where('status', 'active')->update(['status' => 'revoked', 'revoked_at' => now(), 'revocation_reason' => $reason]);
        Audit::record('entitlement.policy_applied', 'order:'.$orderId, ['reason' => $reason, 'policy' => 'phase6-v1']);
    }

    public function detail(int $user, int $id): array
    {
        $e = DB::table('digital_entitlements')->where('id', $id)->where('customer_id', $user)->first() ?? abort(404);
        $edition = DB::table('editions')->find($e->edition_id);
        $book = DB::table('books')->find($edition->book_id);
        $allowed = false;
        $message = 'Access requires review.';
        try {
            $this->access($user, $id);
            $allowed = true;
            $message = 'Download to save or share your purchased file.';
        } catch (HttpExceptionInterface $x) {
            $message = $e->status === 'active' ? $x->getMessage() : 'Access revoked: '.($e->revocation_reason ?? 'policy decision');
        }

        return ['id' => $e->id, 'title' => $book->title, 'edition_id' => $e->edition_id, 'edition_format' => $edition->edition_format, 'status' => $e->status, 'granted_at' => $e->granted_at, 'file_version_id' => $e->file_version_id, 'download_allowed' => $allowed, 'access_message' => $message];
    }
}
