<?php

namespace App\Modules\Refunds\Controllers;

use App\Http\Controllers\AdminController;
use App\Http\Controllers\Controller;
use App\Http\Controllers\CustomerController;
use App\Modules\Payments\Jobs\ProcessRefund;
use App\Modules\Refunds\Services\RefundService;
use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RefundController extends Controller
{
    public function request(Request $r, int $id): array
    {
        if (DB::table('payments')->where('order_id', $id)->where('provider', 'sandbox')->exists()) {
            return app(CustomerController::class)->refundRequest($r, $id);
        }

        return ['data' => app(RefundService::class)->request($r, $id)];
    }

    public function create(Request $r): array
    {
        $r->validate(['order_id' => 'required|integer|min:1']);

        return ['data' => app(RefundService::class)->request($r, $r->integer('order_id'), true)];
    }

    public function approve(Request $r, int $id): array
    {
        $refund = DB::table('refunds')->find($id) ?? abort(404);
        if (DB::table('payments')->where('id', $refund->payment_id)->where('provider', 'sandbox')->exists()) {
            return app(AdminController::class)->refund($r, $id);
        }

        return ['data' => app(RefundService::class)->approve($r, $id)];
    }

    public function index(Request $r): array
    {
        $d = $r->validate(['page' => 'sometimes|integer|min:1', 'status' => 'sometimes|string|max:40']);
        $p = DB::table('refunds')->when(isset($d['status']), fn ($q) => $q->where('status', $d['status']))->orderByDesc('id')->paginate(30);

        return ['data' => $p->items(), 'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'total' => $p->total()]];
    }

    public function retry(Request $r, int $id): array
    {
        $r->validate(['reason' => 'required|string|min:10|max:2000']);
        $refund = DB::table('refunds')->find($id) ?? abort(404);
        abort_unless($refund->status === 'submitted', 409, 'Only an unknown or pending provider refund may be retried with the same key.');
        ProcessRefund::dispatch($id);
        Audit::record('refund.retry', 'refund:'.$id, ['reason' => $r->input('reason')]);

        return ['data' => ['queued' => true]];
    }
}
