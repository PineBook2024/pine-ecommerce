<?php

namespace App\Shared;

use InvalidArgumentException;

final class Money
{
    public static function signedMinor(string|int $value): int
    {
        $value = (string) $value;

        return str_starts_with($value, '-') ? -self::minor(substr($value, 1)) : self::minor($value);
    }

    public static function allocate(int $amount, array $weights): array
    {
        $sum = array_sum($weights);
        if ($amount < 0 || $amount > 100000000 || $sum <= 0 || $sum > 100000000 || min($weights) < 0) {
            throw new InvalidArgumentException('Invalid allocation or supported sandbox monetary limit.');
        }
        $values = [];
        $remainders = [];
        foreach ($weights as $key => $weight) {
            $values[$key] = intdiv($amount * $weight, $sum);
            $remainders[$key] = ($amount * $weight) % $sum;
        }
        arsort($remainders, SORT_NUMERIC);
        $remaining = $amount - array_sum($values);
        foreach ($remainders as $key => $remainder) {
            if ($remaining-- <= 0) {
                break;
            }
            $values[$key]++;
        }

        return $values;
    }

    public static function minor(string|int $value): int
    {
        if (! preg_match('/^\d{1,10}(?:\.\d{1,2})?$/D', (string) $value)) {
            throw new InvalidArgumentException('Invalid monetary amount.');
        }
        $parts = explode('.', (string) $value);

        return ((int) $parts[0] * 100) + (int) str_pad($parts[1] ?? '', 2, '0');
    }

    public static function decimal(int $minor): string
    {
        $sign = $minor < 0 ? '-' : '';
        $minor = abs($minor);

        return $sign.intdiv($minor, 100).'.'.str_pad((string) ($minor % 100), 2, '0', STR_PAD_LEFT);
    }
}
