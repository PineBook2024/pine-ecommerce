<?php

return [
    'pod_mode' => env('POD_MODE', 'blocked'),
    'mock_enabled' => env('POD_MOCK_ENABLED', false),
    'mock_webhook_secret' => env('POD_MOCK_WEBHOOK_SECRET'),
    'download_seconds' => 120,
    'policy_version' => 'phase6-v1',
    'production_provider_status' => 'blocked_no_contracted_provider',
];
