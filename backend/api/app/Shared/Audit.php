<?php

namespace App\Shared;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class Audit
{
    public static function record(string $action, string $target, array $metadata = []): void
    {
        $metadata = SensitiveData::redact($metadata);
        DB::table('audit_events')->insert([
            'actor_user_id' => auth()->id(), 'target_type' => explode(':', $target, 2)[0], 'target_id' => explode(':', $target, 2)[1] ?? null, 'updated_at' => now(),
            'actor_id' => auth()->id(), 'action' => $action, 'target' => $target,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'request_id' => request()->attributes->get('request_id', (string) Str::uuid()), 'created_at' => now(),
        ]);
    }
}
