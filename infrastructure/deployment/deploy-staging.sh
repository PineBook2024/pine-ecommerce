#!/usr/bin/env bash
set -euo pipefail
: "${STAGING_ENV_FILE:?External staging environment file is required}"
: "${RELEASE_REVISION:?Reviewed revision is required}"
[[ "$RELEASE_REVISION" =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid revision'; exit 1; }
[[ -f "$STAGING_ENV_FILE" ]] || { echo 'Staging configuration is missing'; exit 1; }
[[ "${DEPLOY_ENVIRONMENT:-}" == staging ]] || { echo 'This script deploys staging only'; exit 1; }
export STAGING_ENV_FILE RELEASE_REVISION
compose=(docker compose --project-name book-marketplace-staging --env-file "$STAGING_ENV_FILE" -f infrastructure/deployment/staging.compose.yaml)
"${compose[@]}" config --quiet
mkdir -p "${STAGING_BACKUP_DIR:?Use a restricted persistent staging backup directory}"
chmod 700 "$STAGING_BACKUP_DIR"
if [[ -n "$("${compose[@]}" ps -q postgres)" ]]; then
  umask 077
  "${compose[@]}" exec -T postgres pg_dump -U books -d books -Fc > "$STAGING_BACKUP_DIR/pre-$RELEASE_REVISION.dump"
fi
"${compose[@]}" build --pull
"${compose[@]}" up -d --wait postgres redis clamav
"${compose[@]}" run --rm api php artisan migrate --force --no-interaction
"${compose[@]}" run --rm api php artisan db:seed --class=RoleSeeder --force --no-interaction
"${compose[@]}" up -d --force-recreate api worker scheduler nginx storefront dashboard
for attempt in $(seq 1 90); do
  if "${compose[@]}" exec -T api php artisan marketplace:readiness; then
    curl --fail --silent http://127.0.0.1:3302/api/v1/health/ready
    curl --fail --silent http://127.0.0.1:3300/ > /dev/null
    curl --fail --silent http://127.0.0.1:3301/login > /dev/null
    echo 'Staging smoke checks passed. Production launch remains blocked.'
    exit 0
  fi
  sleep 2
done
echo 'Staging readiness failed. Review protected logs and restore/runbook procedures; do not launch production.'
exit 1
