<?php

namespace Tests\Unit;

use App\Shared\Money;
use PHPUnit\Framework\TestCase;

class MoneyTest extends TestCase
{
    public function test_cent_precision_does_not_use_floating_point(): void
    {
        $this->assertSame(30, Money::minor('0.10') + Money::minor('0.20'));
        $this->assertSame(999999999999, Money::minor('9999999999.99'));
        $this->assertSame('-0.01', Money::decimal(-1));
    }

    public function test_fractional_cents_are_rejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Money::minor('1.005');
    }

    public function test_exponential_values_are_rejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Money::minor('1e3');
    }
}
