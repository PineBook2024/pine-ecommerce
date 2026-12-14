<?php

namespace App\Modules\DigitalDelivery\Services;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class FileVersionService
{
    public function approvedFiles(int $skuId, string $role): Builder
    {
        $sku = DB::table('skus')->find($skuId) ?? abort(404);
        $listing = DB::table('seller_listings')->find($sku->listing_id) ?? abort(404);
        $q = DB::table('edition_files')->where('edition_id', $sku->edition_id)->where('file_role', $role)->where('scanning_status', 'clean')->where(fn ($q) => $q->whereNull('validation_status')->orWhereIn('validation_status', ['validated', 'valid']));
        if ($listing->active_revision_id) {
            $snapshot = json_decode(DB::table('listing_revisions')->where('id', $listing->active_revision_id)->value('metadata_snapshot'), true);
            $q->whereIn('id', $snapshot['file_ids'] ?? []);
        } else {
            $q->whereNull('revision_id');
        }

        return $q;
    }

    public function current(int $skuId, string $role = 'master'): ?object
    {
        $file = $this->approvedFiles($skuId, $role)->orderByDesc('version')->first();

        return $file ? $this->register($file) : null;
    }

    public function register(object $file): object
    {
        DB::table('edition_file_versions')->insertOrIgnore(['edition_id' => $file->edition_id, 'edition_file_id' => $file->id, 'file_kind' => $file->file_role, 'storage_key' => $file->private_storage_key, 'version' => $file->version, 'checksum' => $file->hash, 'bytes' => $file->size, 'mime' => $file->mime, 'scan_status' => $file->scanning_status, 'active_at' => now()]);

        return DB::table('edition_file_versions')->where('edition_file_id', $file->id)->first();
    }

    public function usable(object $version): bool
    {
        $f = DB::table('edition_files')->find($version->edition_file_id);

        return ! $version->revoked_at && $version->scan_status === 'clean' && $f && $f->scanning_status === 'clean' && in_array($f->validation_status, [null, 'validated', 'valid'], true) && $version->checksum === $f->hash && $version->storage_key === $f->private_storage_key;
    }
}
