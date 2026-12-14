<?php

namespace App\Modules\Payments\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Payments\Contracts\PaymentGatewayInterface;
use App\Modules\Payments\Jobs\ProcessPaymentEvent;
use App\Modules\Payouts\Contracts\PayoutAdapter;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PaymentWebhookController extends Controller
{
    public function receive(Request $r, string $provider): array
    {
        abort_unless(in_array($provider, ['stripe', 'mock_payout'], true), 503, 'Only configured sandbox providers are supported.');
        abort_if(strlen($r->getContent()) > 1048576, 413);
        $event = $provider === 'mock_payout'
            ? app(PayoutAdapter::class)->verifyWebhook($r->getContent(), $r->header('X-Payout-Signature', ''))
            : app(PaymentGatewayInterface::class)->validateWebhookSignature($r->getContent(), $r->header('Stripe-Signature', ''));
        $hash = hash('sha256', $r->getContent());

        return DB::transaction(function () use ($event, $hash, $provider) {
            DB::table('payment_events')->insertOrIgnore(['provider' => $provider, 'event_id' => $event['event_id'], 'event_type' => $event['type'], 'signature_verification' => true, 'normalized_payload' => json_encode($event), 'payload_hash' => $hash, 'processing_status' => 'received', 'received_at' => now()]);
            $row = DB::table('payment_events')->where('provider', $provider)->where('event_id', $event['event_id'])->lockForUpdate()->first();
            abort_unless(hash_equals($row->payload_hash, $hash), 409, 'Event ID was reused with different content.');
            if ($row->processing_status === 'received') {
                ProcessPaymentEvent::dispatch($row->id)->afterCommit();
            }

            return ['data' => ['accepted' => true, 'event_id' => $event['event_id']]];
        });
    }
}
