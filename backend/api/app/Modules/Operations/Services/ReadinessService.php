<?php

namespace App\Modules\Operations\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class ReadinessService
{
    public function dependencies(): array
    {
        $checks = [];
        foreach (['database' => fn () => DB::selectOne('select 1'), 'cache' => function () {
            $key = 'readiness:'.Str::uuid();
            Cache::put($key, 'ok', 10);
            $ok = Cache::get($key) === 'ok';
            Cache::forget($key);

            return $ok;
        }, 'private_storage' => function () {
            $disk = Storage::disk(config('marketplace.private_disk'));
            $key = 'health/'.Str::uuid();
            try {
                return $disk->put($key, 'ok', ['visibility' => 'private']) && $disk->get($key) === 'ok';
            } finally {
                $disk->delete($key);
            }
        }] as $name => $probe) {
            try {
                $checks[$name] = (bool) $probe();
            } catch (\Throwable) {
                $checks[$name] = false;
            }
        }

        return $checks;
    }

    public function assessment(): array
    {
        $checks = $this->dependencies();
        $productionLike = app()->environment(['staging', 'production']);
        $checks['application_key_configured'] = is_string(config('app.key')) && strlen(config('app.key')) >= 32;
        $checks['queue_timeout_safe'] = (int) config('queue.connections.'.config('queue.default').'.retry_after', 180) > 120;
        $checks['clamav_reachable'] = false;
        if (config('marketplace.scanner') === 'clamav') {
            $socket = @fsockopen(config('marketplace.clamav_host'), config('marketplace.clamav_port'), $errno, $error, 1);
            if ($socket) {
                stream_set_timeout($socket, 1);
                fwrite($socket, "zPING\0");
                $checks['clamav_reachable'] = str_contains((string) fread($socket, 100), 'PONG');
                fclose($socket);
            }
        }
        $checks['debug_disabled'] = ! config('app.debug');
        $checks['https'] = ! $productionLike || str_starts_with(config('app.url'), 'https://');
        $checks['secure_cookie'] = ! $productionLike || config('session.secure') === true;
        $checks['live_payments_disabled'] = ! config('commerce.live_enabled') && ! config('marketplace.live_payments');
        $checks['automatic_payouts_disabled'] = config('finance.kill_switch') && ! config('finance.live_enabled');
        $checks['production_pod_disabled'] = config('fulfillment.pod_mode') === 'blocked' && ! config('marketplace.live_pod');
        $checks['scheduler_heartbeat'] = Cache::get('operations:scheduler_at', 0) > time() - 180;
        $checks['worker_heartbeat'] = Cache::get('operations:worker_at', 0) > time() - 180;
        $checks['private_storage_not_public'] = config('marketplace.private_disk') !== 'public';
        $checks['no_pending_migrations'] = false;
        try {
            $migrator = app('migrator');
            $checks['no_pending_migrations'] = count(array_diff(array_keys($migrator->getMigrationFiles(database_path('migrations'))), $migrator->getRepository()->getRan())) === 0;
        } catch (\Throwable) {
        }

        return ['environment' => app()->environment(), 'revision' => config('app.release_revision', 'unconfigured'), 'checks' => $checks, 'ready' => ! in_array(false, $checks, true), 'production_launch' => 'blocked_pending_owner_security_provider_and_restore_signoff', 'external_marketing' => 'disabled', 'checked_at' => now()->toIso8601String()];
    }

    public function metrics(): array
    {
        return ['failed_jobs' => DB::table('failed_jobs')->count(), 'queued_jobs' => DB::table('jobs')->count(), 'oldest_job_seconds' => max(0, time() - (DB::table('jobs')->min('created_at') ?? time())), 'quarantined_files' => DB::table('edition_files')->whereNotIn('scanning_status', ['clean'])->count(), 'failed_webhooks' => DB::table('payment_events')->where('processing_status', 'failed')->count(), 'finance_exceptions' => DB::table('finance_exceptions')->where('status', 'open')->count(), 'pod_blocked' => DB::table('pod_orders')->whereIn('status', ['blocked', 'error', 'held'])->count(), 'server_errors_24h' => DB::table('operational_events')->where('created_at', '>=', now()->subDay())->where('status_code', '>=', 500)->count(), 'scheduler_age_seconds' => max(0, time() - Cache::get('operations:scheduler_at', 0)), 'worker_age_seconds' => max(0, time() - Cache::get('operations:worker_at', 0))];
    }
}
