<?php

namespace App\Modules\Checkout\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Checkout\Services\CommerceService;
use App\Modules\Checkout\Services\QuoteService;
use App\Modules\Payments\Services\PaymentService;
use Illuminate\Http\Request;

class CheckoutController extends Controller
{
    public function quote(Request $r): array
    {
        $q = app(QuoteService::class);

        return ['data' => $q->present($q->create($r, $q->input($r))), ...($r->attributes->get('new_guest_token') ? ['guest_token' => $r->attributes->get('new_guest_token')] : [])];
    }

    public function showQuote(Request $r, string $id): array
    {
        $q = app(QuoteService::class);
        $row = $q->owned($r, $id);

        return ['data' => [...$q->present($q->snapshot($row)), 'quote_id' => $row->id, 'priced_at' => $row->priced_at, 'expires_at' => $row->expires_at, 'expired' => now()->gte($row->expires_at)]];
    }

    public function start(Request $r): array
    {
        $d = $r->validate(['quote_id' => 'required|uuid']);

        return ['data' => app(CommerceService::class)->start($r, $d['quote_id'], $r->header('Idempotency-Key', ''))];
    }

    public function payment(Request $r, string $id): array
    {
        app(CommerceService::class)->owned($r, $id);

        return ['data' => app(PaymentService::class)->start($id)];
    }

    public function status(Request $r, string $id): array
    {
        $service = app(CommerceService::class);

        return ['data' => $service->status($service->owned($r, $id))];
    }

    public function cancel(Request $r, string $id): array
    {
        app(CommerceService::class)->owned($r, $id);
        app(PaymentService::class)->cancel($id, $r->user()->id);

        return $this->status($r, $id);
    }
}
