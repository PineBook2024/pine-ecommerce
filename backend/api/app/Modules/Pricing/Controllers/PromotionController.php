<?php

namespace App\Modules\Pricing\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Pricing\Services\PromotionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PromotionController extends Controller
{
    public function __construct(private PromotionService $promotions) {}

    private function admin(Request $r): bool
    {
        return $r->is('api/v1/admin/*');
    }

    public function index(Request $r): array
    {
        $r->validate(['page' => 'sometimes|integer|min:1', 'status' => 'sometimes|in:draft,scheduled,active,paused,expired,cancelled']);
        $q = DB::table('promotions')->when(! $this->admin($r), fn ($q) => $q->where('seller_id', $r->attributes->get('seller')->id)->where('owner_type', 'seller'))->when($r->has('status'), fn ($q) => $q->where('status', $r->input('status')));
        $p = $q->orderByDesc('id')->paginate(30);

        return ['data' => collect($p->items())->map(fn ($row) => $this->promotions->detail($row->id)), 'meta' => ['current_page' => $p->currentPage(), 'last_page' => $p->lastPage(), 'total' => $p->total()]];
    }

    public function create(Request $r): array
    {
        return ['data' => $this->promotions->save($r, null, $this->admin($r))];
    }

    public function update(Request $r, int $id): array
    {
        return ['data' => $this->promotions->save($r, $id, $this->admin($r))];
    }

    public function approve(Request $r, int $id): array
    {
        return ['data' => $this->promotions->transition($r, $id, 'approve', true)];
    }

    public function pause(Request $r, int $id): array
    {
        return ['data' => $this->promotions->transition($r, $id, 'pause', $this->admin($r))];
    }

    public function cancel(Request $r, int $id): array
    {
        return ['data' => $this->promotions->transition($r, $id, 'cancel', $this->admin($r))];
    }
}
