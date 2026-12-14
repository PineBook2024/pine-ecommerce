<?php

namespace App\Modules\DigitalDelivery\Services;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DeliveryService
{
    public function intent(Request $r): array
    {
        return app(CatalogUploads::class)->intent($r);
    }

    public function upload(Request $r, string $id): array
    {
        return app(CatalogUploads::class)->upload($r, $id);
    }

    public function authorize(int $userId, int $entitlementId): array
    {
        [$e,$v] = app(EntitlementService::class)->access($userId, $entitlementId);
        $id = (string) Str::uuid();
        $expires = now()->addSeconds(config('fulfillment.download_seconds', 120));
        DB::table('download_events')->insert(['id' => $id, 'entitlement_id' => $e->id, 'customer_id' => $userId, 'file_id' => $v->edition_file_id, 'file_version_id' => $v->id, 'performed_at' => now(), 'expires_at' => $expires, 'result' => 'authorized', 'ip_hash' => hash_hmac('sha256', (string) request()->ip(), config('app.key')), 'user_agent_summary' => substr(preg_replace('/[^a-zA-Z0-9 .\/-]/', '', (string) request()->userAgent()), 0, 120), 'request_id' => request()->attributes->get('request_id', (string) Str::uuid())]);
        $ext = match ($v->mime) {
            'application/pdf' => 'pdf','audio/mpeg' => 'mp3','audio/mp4','audio/x-m4a' => 'm4a','audio/wav','audio/x-wav' => 'wav','application/zip','application/x-zip-compressed' => 'zip',default => 'epub'
        };

        if (DB::table('editions')->where('id', $e->edition_id)->value('edition_format') === 'epub') {
            $ext = 'epub';
        }

        return ['data' => ['url' => URL::temporarySignedRoute('download.redeem', $expires, ['event' => $id]), 'expires_at' => $expires->toIso8601String(), 'filename' => 'book-'.$e->edition_id.'.'.$ext, 'mime' => $v->mime, 'bytes' => $v->bytes]];
    }

    public function redeem(Request $r, string $id): StreamedResponse
    {
        abort_unless($r->hasValidSignature(), 403, 'Download link expired or invalid.');
        $v = DB::transaction(function () use ($r, $id) {
            $event = DB::table('download_events')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_unless(! $event->consumed_at && now()->lt($event->expires_at), 403, 'Download link expired or already used.');
            [$e,$v] = app(EntitlementService::class)->access($r->user()->id, $event->entitlement_id);
            abort_unless($event->file_version_id === $v->id, 403);
            abort_unless(Storage::disk(config('marketplace.private_disk'))->exists($v->storage_key), 404, 'Private file unavailable.');
            DB::table('download_events')->where('id', $id)->update(['consumed_at' => now(), 'result' => 'downloaded']);

            return $v;
        });
        $ext = match ($v->mime) {
            'application/pdf' => 'pdf','audio/mpeg' => 'mp3','audio/mp4','audio/x-m4a' => 'm4a','audio/wav','audio/x-wav' => 'wav','application/zip','application/x-zip-compressed' => 'zip',default => 'epub'
        };

        if (DB::table('editions')->where('id', $v->edition_id)->value('edition_format') === 'epub') {
            $ext = 'epub';
        }

        return Storage::disk(config('marketplace.private_disk'))->download($v->storage_key, 'book.'.$ext, ['Content-Type' => $v->mime, 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }
}
