<?php

namespace App\Modules\FileSecurity\Validators;

class AudioPackageValidator
{
    public function validate(string $path): void
    {
        $zip = new \ZipArchive;
        abort_unless($zip->open($path) === true, 422, 'Invalid audiobook package.');
        try {
            abort_unless($zip->numFiles > 0 && $zip->numFiles <= 500, 422, 'Audiobook package entry limit exceeded.');
            $expanded = 0;
            $audio = 0;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $e = $zip->statIndex($i);
                $name = $e['name'];
                $expanded += $e['size'];
                abort_if(str_contains($name, '..') || str_contains($name, '\\') || str_contains($name, ':') || str_starts_with($name, '/') || $expanded > 512 * 1024 * 1024 || $e['size'] > max(1048576, ($e['comp_size'] ?? 0) * 100), 422, 'Unsafe audiobook archive.');
                $opsys = 0;
                $attrs = 0;
                $zip->getExternalAttributesIndex($i, $opsys, $attrs);
                abort_if((($attrs >> 16) & 0170000) === 0120000, 422, 'Archive links are forbidden.');
                if (str_ends_with($name, '/')) {
                    continue;
                }$ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
                abort_unless(in_array($ext, ['mp3', 'm4a', 'wav', 'json'], true), 422, 'Only audio chapters and metadata JSON are allowed.');
                $stream = $zip->getStream($name);
                abort_unless($stream, 422, 'Unreadable audio chapter.');
                try {
                    $head = fread($stream, 16);
                } finally {
                    fclose($stream);
                }
                if ($ext === 'json') {
                    abort_if($e['size'] > 65536, 422, 'Metadata too large.');
                    abort_unless(is_array(json_decode($zip->getFromIndex($i), true)), 422, 'Invalid package metadata.');

                    continue;
                }
                $valid = match ($ext) {
                    'mp3' => str_starts_with($head, 'ID3') || (strlen($head) > 1 && ord($head[0]) === 255 && (ord($head[1]) & 224) === 224),'m4a' => substr($head, 4, 4) === 'ftyp','wav' => substr($head, 0, 4) === 'RIFF' && substr($head, 8, 4) === 'WAVE',default => false
                };
                abort_unless($valid, 422, 'Invalid audio chapter content.');
                $audio++;
            }abort_unless($audio > 0, 422, 'An audiobook package needs audio chapters.');
        } finally {
            $zip->close();
        }
    }
}
