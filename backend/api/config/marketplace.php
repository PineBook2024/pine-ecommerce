<?php

return [
    'sandbox_checkout' => env('MARKETPLACE_SANDBOX_CHECKOUT', false),
    'live_payments' => false, 'live_pod' => false, 'native_digital_checkout' => false,
    'sandbox_webhook_secret' => env('SANDBOX_WEBHOOK_SECRET'),
    'commission_bps' => (int) env('SANDBOX_COMMISSION_BPS', 1000),
    'sandbox_shipping_minor' => (int) env('SANDBOX_SHIPPING_MINOR', 500),
    'sandbox_tax_bps' => (int) env('SANDBOX_TAX_BPS', 0),
    'private_disk' => env('PRIVATE_FILESYSTEM_DISK', 'local'),
    'meili_enabled' => env('MEILI_ENABLED', false),
    'meili_url' => env('MEILI_URL', 'http://127.0.0.1:7700'),
    'meili_key' => env('MEILI_MASTER_KEY'),
    'scanner' => env('UPLOAD_SCANNER', 'clamav'),
    'clamav_host' => env('CLAMAV_HOST', '127.0.0.1'),
    'clamav_port' => (int) env('CLAMAV_PORT', 3310),
];
