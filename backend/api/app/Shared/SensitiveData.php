<?php

namespace App\Shared;

final class SensitiveData
{
    public static function redact(mixed $value): mixed
    {
        if (is_array($value)) {
            $out = [];
            foreach ($value as $key => $item) {
                $out[$key] = preg_match('/password|secret|token|credential|authorization|cookie|email|bank|otp|signed.?url/i', (string) $key) ? '[REDACTED]' : self::redact($item);
            }

            return $out;
        }if (is_object($value)) {
            return '[OBJECT REDACTED]';
        }if (is_string($value)) {
            return preg_replace('/Bearer\s+[A-Za-z0-9._~+\/-]+/i', 'Bearer [REDACTED]', $value);
        }

        return $value;
    }
}
