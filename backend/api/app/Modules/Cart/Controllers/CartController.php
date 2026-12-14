<?php

namespace App\Modules\Cart\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Cart\Services\CartService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CartController extends Controller
{
    public function __construct(private CartService $carts) {}

    private function wrap(Request $r, array $data): array
    {
        return ['data' => $data, ...($r->attributes->get('new_guest_token') ? ['guest_token' => $r->attributes->get('new_guest_token')] : [])];
    }

    public function show(Request $r): array
    {
        $d = $r->validate(['currency' => 'sometimes|in:USD,CAD', 'market' => 'sometimes|in:US,CA']);

        return DB::transaction(fn () => $this->wrap($r, $this->carts->view($this->carts->current($r, $d['currency'] ?? 'USD', $d['market'] ?? 'US'), $this->carts->user($r)?->id)));
    }

    public function save(Request $r, ?int $id = null): array
    {
        return $this->wrap($r, $this->carts->save($r, $id));
    }

    public function merge(Request $r): array
    {
        $r->merge(['guest_token' => $r->input('guest_token') ?? $r->header('X-Guest-Cart')]);

        return ['data' => $this->carts->merge($r)];
    }
}
