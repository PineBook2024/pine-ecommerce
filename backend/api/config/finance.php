<?php

return ['enabled' => env('FINANCE_SANDBOX_ENABLED', false), 'payout_mode' => env('PAYOUT_MODE', 'blocked'), 'kill_switch' => env('PAYOUT_KILL_SWITCH', true), 'mock_secret' => env('PAYOUT_MOCK_WEBHOOK_SECRET'), 'live_enabled' => false, 'dual_control' => true, 'live_gate' => 'blocked_entity_country_provider_funds_flow_approval_required'];
