<?php

namespace App\Jobs;

use App\Modules\DigitalDelivery\Services\MalwareScanner;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class ScanEditionFile implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public int $timeout = 120;

    public function __construct(public int $fileId) {}

    public function backoff(): array
    {
        return [30, 120, 600, 1800];
    }

    public function handle(): void
    {
        $file = DB::table('edition_files')->where('id', $this->fileId)->first();
        if (! $file || $file->scanning_status === 'clean' || $file->scanning_status === 'infected') {
            return;
        }
        $status = app(MalwareScanner::class)->scan($file->private_storage_key, $file->hash);
        $derivative = null;
        if ($status === 'clean' && in_array($file->file_role, ['cover', 'gallery'], true)) {
            if (! function_exists('imagecreatefromstring')) {
                throw new RuntimeException('GD is required to generate safe cover derivatives.');
            }
            $image = @imagecreatefromstring(Storage::disk(config('marketplace.private_disk'))->get($file->private_storage_key));
            if (! $image) {
                throw new RuntimeException('Cover could not be decoded.');
            }
            if ($file->file_role === 'cover' && imagesx($image) / imagesy($image) < 0.35) {
                DB::table('edition_files')->where('id', $file->id)->update(['cover_derivative_key' => null, 'scanning_status' => 'clean', 'validation_status' => 'rejected', 'updated_at' => now()]);

                return;
            }
            $scale = min(1, 900 / max(imagesx($image), imagesy($image)));
            $target = imagecreatetruecolor((int) max(1, imagesx($image) * $scale), (int) max(1, imagesy($image) * $scale));
            imagefill($target, 0, 0, imagecolorallocate($target, 255, 255, 255));
            imagecopyresampled($target, $image, 0, 0, 0, 0, imagesx($target), imagesy($target), imagesx($image), imagesy($image));
            ob_start();
            imagejpeg($target, null, 85);
            $bytes = ob_get_clean();
            $derivative = 'covers/derivatives/'.$file->id.'.jpg';
            if (! Storage::disk(config('marketplace.private_disk'))->put($derivative, $bytes, ['visibility' => 'private'])) {
                throw new RuntimeException('Cover derivative storage failed.');
            }
        }
        DB::table('edition_files')->where('id', $file->id)->update(['cover_derivative_key' => $derivative, 'scanning_status' => $status, 'validation_status' => $status === 'clean' ? 'validated' : 'rejected', 'updated_at' => now()]);
    }

    public function failed(?\Throwable $exception): void
    {
        DB::table('edition_files')->where('id', $this->fileId)->where('scanning_status', 'pending')->update(['scanning_status' => 'failed', 'validation_status' => 'rejected', 'updated_at' => now()]);
    }
}
