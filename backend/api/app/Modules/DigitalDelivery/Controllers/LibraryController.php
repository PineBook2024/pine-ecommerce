<?php

namespace App\Modules\DigitalDelivery\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\DigitalDelivery\Services\DeliveryService;
use App\Modules\DigitalDelivery\Services\EntitlementService;
use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class LibraryController extends Controller
{
    public function download(Request $r, int $id): array
    {
        try {
            return app(DeliveryService::class)->authorize($r->user()->id, $id);
        } catch (HttpExceptionInterface $e) {
            Audit::record('download.denied', 'entitlement:'.$id, ['status' => $e->getStatusCode()]);
            throw $e;
        }
    }

    public function index(Request $r): array
    {
        $d = $r->validate(['page' => 'sometimes|integer|min:1', 'status' => 'sometimes|in:active,revoked', 'q' => 'sometimes|nullable|string|max:120']);
        $page = DB::table('digital_entitlements as e')->join('editions as ed', 'ed.id', '=', 'e.edition_id')->join('books as b', 'b.id', '=', 'ed.book_id')->where('e.customer_id', $r->user()->id)->when(isset($d['status']), fn ($q) => $q->where('e.status', $d['status']))->when(! empty($d['q']), fn ($q) => $q->where('b.title', 'like', '%'.$d['q'].'%'))->orderByDesc('e.id')->select('e.id')->paginate(20);
        $page->setCollection($page->getCollection()->map(fn ($e) => app(EntitlementService::class)->detail($r->user()->id, $e->id)));

        return ['data' => $page];
    }

    public function show(Request $r, int $id): array
    {
        return ['data' => app(EntitlementService::class)->detail($r->user()->id, $id)];
    }
}
