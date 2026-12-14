<?php

return [
    'enabled' => env('COMMERCE_SANDBOX_ENABLED', false),
    'gateway' => 'stripe',
    'stripe_secret' => env('STRIPE_TEST_SECRET_KEY'),
    'stripe_webhook_secret' => env('STRIPE_TEST_WEBHOOK_SECRET'),
    'stripe_api_version' => env('STRIPE_API_VERSION', '2025-02-24.acacia'),
    'return_url' => env('COMMERCE_RETURN_URL', 'http://localhost:3000/checkout/result'),
    'tax_adapter' => env('COMMERCE_TAX_ADAPTER', 'disabled'),
    'shipping_adapter' => env('COMMERCE_SHIPPING_ADAPTER', 'disabled'),
    'test_tax_bps' => (int) env('COMMERCE_TEST_TAX_BPS', 0),
    'test_shipping_minor' => (int) env('COMMERCE_TEST_SHIPPING_MINOR', 500),
    'live_enabled' => false,
    'native_digital_enabled' => false,
];
