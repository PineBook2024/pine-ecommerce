<?php

namespace App\Modules\DigitalDelivery\Services;

use App\Jobs\ScanEditionFile;
use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Catalog\Services\RevisionService;
use App\Modules\FileSecurity\Validators\AudioPackageValidator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CatalogUploads
{
    public function __construct(private RevisionService $revisions, private CatalogService $catalog) {}

    public function intent(Request $request): array
    {
        $request->merge(['file_role' => $request->input('kind', $request->input('file_role'))]);
        $data = $request->validate(['edition_id' => 'required|integer', 'file_role' => 'required|in:master,rights,print,print_cover,cover,gallery', 'filename' => 'required|string|max:200', 'size_bytes' => 'required|integer|min:1|max:104857600', 'hash_sha256' => 'required|regex:/^[a-f0-9]{64}$/', 'mime' => 'required|string|max:100', 'alt_text' => 'required_if:file_role,cover,gallery|nullable|string|max:250']);
        $sku = DB::table('skus')->where('edition_id', $data['edition_id'])->whereExists(fn ($q) => $q->selectRaw('1')->from('seller_listings')->whereColumn('seller_listings.id', 'skus.listing_id')->where('seller_id', $request->attributes->get('seller')->id))->first() ?? abort(404);

        return DB::transaction(function () use ($request, $data, $sku) {
            $listing = $this->revisions->editable($request, $sku->listing_id);
            $snapshot = $this->revisions->snapshot($listing);
            abort_if($data['file_role'] === 'gallery' && count(array_filter($this->revisions->files($snapshot), fn ($file) => $file['file_role'] === 'gallery')) >= 12 && ! $request->integer('replace_file_id'), 422, 'A book supports up to 12 gallery images.');
            $edition = collect($snapshot['editions'])->firstWhere('id', $data['edition_id']) ?? abort(404);
            $extension = strtolower(pathinfo($data['filename'], PATHINFO_EXTENSION));
            abort_if(in_array($data['file_role'], ['cover', 'gallery'], true) && trim(strip_tags($data['alt_text'] ?? '')) === '', 422, 'Cover alt text is required.');
            $allowed = $this->allowed($edition['edition_format'], $data['file_role']);
            abort_unless(isset($allowed[$extension]) && in_array($data['mime'], $allowed[$extension], true), 422, 'Extension and MIME must match the upload purpose.');
            abort_if(in_array($data['file_role'], ['cover', 'gallery'], true) && $data['size_bytes'] > 10 * 1024 * 1024, 422, 'Cover images are limited to 10 MB.');
            $listing = $this->saveFileRevision($listing, $snapshot, $data['file_role'], 'catalog.upload_initiated');
            $id = (string) Str::uuid();
            $expires = now()->addMinutes(15);
            DB::table('upload_intents')->insert(['id' => $id, 'seller_id' => $listing->seller_id, 'listing_id' => $listing->id, 'edition_id' => $edition['id'], 'revision_id' => $listing->working_revision_id, 'uploaded_by' => $request->user()->id, 'file_role' => $data['file_role'], 'storage_key' => 'catalog/'.$listing->seller_id.'/'.Str::uuid(), 'expected_size' => $data['size_bytes'], 'expected_hash' => $data['hash_sha256'], 'extension' => $extension, 'mime' => $data['mime'], 'alt_text' => isset($data['alt_text']) ? trim(strip_tags($data['alt_text'])) : null, 'expires_at' => $expires]);
            $url = URL::temporarySignedRoute('catalog.upload', $expires, ['id' => $id]);

            return ['data' => ['id' => $id, 'upload_path' => '/seller/files/'.$id.'/upload?'.parse_url($url, PHP_URL_QUERY), 'method' => 'POST', 'expires_at' => $expires->toIso8601String(), 'max_bytes' => 104857600, 'version' => $listing->lock_version]];
        });
    }

    public function allowed(string $format, string $kind): array
    {
        if (in_array($kind, ['cover', 'gallery'], true)) {
            return ['jpg' => ['image/jpeg'], 'jpeg' => ['image/jpeg'], 'png' => ['image/png'], 'webp' => ['image/webp']];
        }
        if (in_array($kind, ['rights', 'print', 'print_cover'], true)) {
            return ['pdf' => ['application/pdf']];
        }

        return match ($format) {
            'pdf' => ['pdf' => ['application/pdf']],
            'epub' => ['epub' => ['application/epub+zip', 'application/zip']],
            'audiobook' => ['zip' => ['application/zip', 'application/x-zip-compressed'], 'mp3' => ['audio/mpeg'], 'm4a' => ['audio/mp4', 'audio/x-m4a'], 'wav' => ['audio/wav', 'audio/x-wav']],
            default => [],
        };
    }

    public function upload(Request $request, string $id): array
    {
        abort_unless($request->hasValidSignature(), 403, 'Upload signature is invalid or expired.');
        $request->validate(['file' => 'required|file|max:102400']);

        return DB::transaction(function () use ($request, $id) {
            $intent = DB::table('upload_intents')->where('id', $id)->where('seller_id', $request->attributes->get('seller')->id)->where('uploaded_by', $request->user()->id)->lockForUpdate()->first() ?? abort(404);
            abort_unless(! $intent->completed_at && now()->lt($intent->expires_at), 409, 'Upload intent expired or used.');
            $listing = $this->catalog->listing($request, $intent->listing_id, true);
            abort_unless($listing->working_revision_id === $intent->revision_id && ! in_array($listing->status, ['submitted', 'in_review', 'suspended', 'archived'], true), 409, 'Draft revision changed. Create a new intent.');
            $snapshot = $this->revisions->snapshot($listing);
            $replaceId = $request->integer('replace_file_id');
            if ($replaceId) {
                abort_unless(in_array($replaceId, $snapshot['file_ids'], true) && DB::table('edition_files')->where('id', $replaceId)->where('listing_id', $listing->id)->where('edition_id', $intent->edition_id)->where('file_role', $intent->file_role)->exists(), 409, 'The file to replace has changed. Refresh before retrying.');
            }
            abort_if($intent->file_role === 'gallery' && ! $replaceId && count(array_filter($this->revisions->files($snapshot), fn ($file) => $file['file_role'] === 'gallery')) >= 12, 422, 'A book supports up to 12 gallery images.');
            $file = $request->file('file');
            $extension = strtolower($file->getClientOriginalExtension());
            abort_unless($extension === $intent->extension && $file->getSize() === $intent->expected_size && hash_equals($intent->expected_hash, hash_file('sha256', $file->getRealPath())), 422, 'Upload extension, size or SHA-256 does not match its intent.');
            $mime = $file->getMimeType();
            $format = DB::table('editions')->where('id', $intent->edition_id)->value('edition_format');
            abort_unless(in_array($mime, $this->allowed($format, $intent->file_role)[$extension] ?? [], true), 422, 'File signature/MIME does not match its format.');
            abort_unless($file->getSize() >= 5, 422, 'File is too short for its declared format.');
            $head = file_get_contents($file->getRealPath(), false, null, 0, 16);
            if ($extension === 'zip') {
                app(AudioPackageValidator::class)->validate($file->getRealPath());
            }
            if ($extension === 'pdf') {
                abort_unless(str_starts_with($head, '%PDF-'), 422, 'Invalid PDF signature.');
            }
            if ($extension === 'mp3') {
                abort_unless(str_starts_with($head, 'ID3') || (ord($head[0]) === 255 && (ord($head[1]) & 224) === 224), 422, 'Invalid MP3 signature.');
            }
            if ($extension === 'm4a') {
                abort_unless(substr($head, 4, 4) === 'ftyp', 422, 'Invalid M4A signature.');
            }
            if ($extension === 'wav') {
                abort_unless(substr($head, 0, 4) === 'RIFF' && substr($head, 8, 4) === 'WAVE', 422, 'Invalid WAV signature.');
            }
            if ($extension === 'epub') {
                $zip = new \ZipArchive;
                abort_unless($zip->open($file->getRealPath()) === true, 422, 'Invalid EPUB.');
                try {
                    $mimeEntry = $zip->statName('mimetype');
                    $container = $zip->statName('META-INF/container.xml');
                    abort_unless($mimeEntry && $mimeEntry['size'] === 20 && $container && $container['size'] <= 1048576 && $zip->numFiles <= 10000, 422, 'Invalid EPUB container.');
                    $expanded = 0;
                    for ($i = 0; $i < $zip->numFiles; $i++) {
                        $entry = $zip->statIndex($i);
                        $expanded += $entry['size'];
                        abort_if(str_contains($entry['name'], '..') || str_starts_with($entry['name'], '/') || $expanded > 512 * 1024 * 1024, 422, 'Unsafe EPUB archive.');
                    }
                    abort_unless($zip->getFromName('mimetype') === 'application/epub+zip', 422, 'Invalid EPUB mimetype.');
                } finally {
                    $zip->close();
                }
            }
            if (in_array($intent->file_role, ['cover', 'gallery'], true)) {
                $dimensions = @getimagesize($file->getRealPath());
                abort_unless($dimensions && $dimensions[0] >= 300 && $dimensions[1] >= 300 && $dimensions[0] <= 8000 && $dimensions[1] <= 8000 && $dimensions[0] * $dimensions[1] <= 32000000, 422, 'Cover dimensions must be 300�8000 pixels, at most 32 megapixels.');
            }
            if ($intent->file_role === 'cover') {
                abort_unless($dimensions[0] / $dimensions[1] >= 0.35, 422, 'Upload the full front cover, not a thin spine. Cover width must be at least 35% of its height.');
            }
            $stream = fopen($file->getRealPath(), 'rb');
            try {
                abort_unless(Storage::disk(config('marketplace.private_disk'))->put($intent->storage_key, $stream, ['visibility' => 'private']), 503);
            } finally {
                fclose($stream);
            }
            $version = 1 + (int) DB::table('edition_files')->where('edition_id', $intent->edition_id)->where('file_role', $intent->file_role)->max('version');
            $fileId = DB::table('edition_files')->insertGetId(['edition_id' => $intent->edition_id, 'listing_id' => $listing->id, 'revision_id' => $intent->revision_id, 'uploaded_by' => $request->user()->id, 'file_role' => $intent->file_role, 'private_storage_key' => $intent->storage_key, 'hash' => $intent->expected_hash, 'size' => $intent->expected_size, 'mime' => $mime, 'original_extension' => $extension, 'alt_text' => $intent->alt_text, 'version' => $version, 'scanning_status' => 'pending', 'validation_status' => 'uploaded', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('upload_intents')->where('id', $id)->update(['completed_at' => now()]);
            $snapshot = $this->revisions->snapshot($listing);
            $snapshot['file_ids'] = array_values(array_filter($snapshot['file_ids'], fn ($existing) => $intent->file_role === 'gallery' ? $existing !== $replaceId : ! DB::table('edition_files')->where('id', $existing)->where('edition_id', $intent->edition_id)->where('file_role', $intent->file_role)->exists()));
            $snapshot['file_ids'][] = $fileId;
            $listing = $this->saveFileRevision($listing, $snapshot, $intent->file_role, 'catalog.file_uploaded');

            return ['data' => ['id' => $fileId, 'validation_status' => 'uploaded', 'scanning_status' => 'pending', 'version' => $listing->lock_version]];
        });
    }

    public function complete(Request $request, int $id): array
    {
        $image = DB::transaction(function () use ($request, $id) {
            $file = DB::table('edition_files')->where('id', $id)->where('listing_id', function ($q) use ($request, $id) {
                $q->select('listing_id')->from('edition_files as owned_files')->join('seller_listings', 'seller_listings.id', '=', 'owned_files.listing_id')->where('owned_files.id', $id)->where('seller_listings.seller_id', $request->attributes->get('seller')->id);
            })->lockForUpdate()->first() ?? abort(404);
            $listing = $this->catalog->listing($request, $file->listing_id, true);
            abort_unless(in_array($id, $this->revisions->snapshot($listing)['file_ids'], true), 409, 'File is not part of the current revision.');
            $image = in_array($file->file_role, ['cover', 'gallery'], true);
            if ($file->validation_status === 'uploaded') {
                DB::table('edition_files')->where('id', $id)->update(['validation_status' => 'scanning']);
                if (! $image) {
                    ScanEditionFile::dispatch($id)->afterCommit();
                }
            }

            return $image;
        });
        $scanError = null;
        if ($image) {
            try {
                (new ScanEditionFile($id))->handle();
            } catch (\Throwable $error) {
                report($error);
                if (config('queue.default') !== 'sync') {
                    try {
                        ScanEditionFile::dispatch($id)->delay(now()->addSeconds(30));
                    } catch (\Throwable $queueError) {
                        report($queueError);
                    }
                }
                $scanError = 'Image uploaded, but processing is temporarily unavailable. Use Retry scan in a moment.';
            }
        }
        $file = DB::table('edition_files')->find($id);
        if ($image && $file->scanning_status === 'clean' && $file->validation_status === 'rejected') {
            $scanError = 'This cover image is too narrow. Replace it with the full front cover, not a thin spine.';
        }
        if ($image && $file->scanning_status === 'infected') {
            $scanError = 'This image failed scanning and will not be published. Replace it with a valid image.';
        }

        return ['data' => ['id' => $id, 'validation_status' => $file->validation_status, 'scanning_status' => $file->scanning_status, 'scan_error' => $scanError]];
    }

    public function preview(Request $request, int $id): StreamedResponse
    {
        $file = DB::table('edition_files')->where('id', $id)->first() ?? abort(404);
        $listing = $this->catalog->listing($request, $file->listing_id);
        abort_unless(in_array($id, $this->revisions->snapshot($listing)['file_ids'], true), 404);
        abort_unless($file->scanning_status === 'clean' && $file->validation_status === 'validated', 409, 'Preview is available after scanning completes.');
        $image = in_array($file->file_role, ['cover', 'gallery'], true);
        $key = $image ? $file->cover_derivative_key : $file->private_storage_key;
        abort_unless($key && Storage::disk(config('marketplace.private_disk'))->exists($key), 404);
        $mime = $image ? 'image/jpeg' : $file->mime;
        $inline = $image || $mime === 'application/pdf' || str_starts_with($mime, 'audio/');

        return Storage::disk(config('marketplace.private_disk'))->response($key, $file->file_role.'-v'.$file->version.'.'.($image ? 'jpg' : $file->original_extension), ['Content-Type' => $mime, 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "sandbox; default-src 'none'"], $inline ? 'inline' : 'attachment');
    }

    public function remove(Request $request, int $id): array
    {
        return DB::transaction(function () use ($request, $id) {
            $file = DB::table('edition_files')->where('id', $id)->first() ?? abort(404);
            $listing = $this->revisions->editable($request, $file->listing_id);
            $snapshot = $this->revisions->snapshot($listing);
            abort_unless(in_array($id, $snapshot['file_ids'], true), 404);
            $snapshot['file_ids'] = array_values(array_filter($snapshot['file_ids'], fn ($fileId) => $fileId !== $id));
            foreach ($snapshot['rights'] as &$right) {
                if (($right['evidence_file_id'] ?? null) === $id) {
                    $right['evidence_file_id'] = null;
                }
            }
            $listing = $this->saveFileRevision($listing, $snapshot, $file->file_role, 'catalog.file_removed');

            return ['data' => ['id' => $id, 'version' => $listing->lock_version]];
        });
    }

    private function saveFileRevision(object $listing, array $snapshot, string $role, string $action): object
    {
        $status = $listing->status;
        $updated = $this->revisions->save($listing, $snapshot, $action);
        if (in_array($role, ['cover', 'gallery'], true) && $status === 'approved' && $updated->active_revision_id) {
            DB::table('seller_listings')->where('id', $listing->id)->update(['status' => 'approved']);
            $updated->status = 'approved';
        }

        return $updated;
    }
}
