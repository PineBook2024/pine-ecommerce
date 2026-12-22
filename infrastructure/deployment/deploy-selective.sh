#!/usr/bin/env bash
# Update only the services whose reviewed images were built for this revision.
set -euo pipefail

: "${STAGING_ENV_FILE:?External staging environment file is required}"
: "${STAGING_BACKUP_DIR:?Restricted backup directory is required}"
: "${STAGING_IMAGE_PREFIX:?Image prefix is required}"
: "${RELEASE_REVISION:?Reviewed source revision is required}"
[[ "${DEPLOY_ENVIRONMENT:-}" == staging ]] || { echo 'This script deploys staging only'; exit 1; }
[[ "$RELEASE_REVISION" =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid release revision'; exit 1; }
[[ -f "$STAGING_ENV_FILE" ]] || { echo 'Staging configuration is missing'; exit 1; }
for selected in "${DEPLOY_API:-}" "${DEPLOY_STOREFRONT:-}" "${DEPLOY_DASHBOARD:-}"; do
  [[ "$selected" == true || "$selected" == false ]] || { echo 'Invalid service selection'; exit 1; }
done
[[ "$DEPLOY_API" == true || "$DEPLOY_STOREFRONT" == true || "$DEPLOY_DASHBOARD" == true ]] || {
  echo 'No services selected'; exit 1;
}

running_revision() {
  local service="$1" image_service="${2:-$1}" container image revision
  container="$(docker ps --filter 'label=com.docker.compose.project=book-marketplace-staging' \
    --filter "label=com.docker.compose.service=$service" --format '{{.ID}}')"
  [[ "$container" =~ ^[a-f0-9]{12,64}$ ]] || { echo "Expected one running $service container" >&2; return 1; }
  image="$(docker inspect --format '{{.Config.Image}}' "$container")"
  [[ "$image" == "$STAGING_IMAGE_PREFIX-$image_service:"* ]] || { echo "Unexpected $service image" >&2; return 1; }
  revision="${image##*:}"
  [[ "$revision" =~ ^[a-f0-9]{40}$ ]] || { echo "Invalid running $service revision" >&2; return 1; }
  printf '%s\n' "$revision"
}

old_api="$(running_revision api)"
old_storefront="$(running_revision storefront)"
old_dashboard="$(running_revision dashboard)"
[[ "$(running_revision worker api)" == "$old_api" && "$(running_revision scheduler api)" == "$old_api" ]] || {
  echo 'API, worker and scheduler revisions differ; inspect the live stack first'; exit 1;
}

export API_REVISION="$old_api" STOREFRONT_REVISION="$old_storefront" DASHBOARD_REVISION="$old_dashboard"
if [[ "$DEPLOY_API" == true ]]; then API_REVISION="$RELEASE_REVISION"; fi
if [[ "$DEPLOY_STOREFRONT" == true ]]; then STOREFRONT_REVISION="$RELEASE_REVISION"; fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then DASHBOARD_REVISION="$RELEASE_REVISION"; fi
export API_REVISION STOREFRONT_REVISION DASHBOARD_REVISION STAGING_ENV_FILE

compose=(docker compose --project-name book-marketplace-staging --env-file "$STAGING_ENV_FILE" -f infrastructure/deployment/staging.compose.yaml)
"${compose[@]}" config --quiet

wait_for_url() {
  local url="$1" attempts="$2"
  for ((i = 0; i < attempts; i++)); do
    if curl --fail --silent --show-error --max-time 5 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo "Readiness failed: $url" >&2
  return 1
}

wait_for_api() {
  for ((i = 0; i < 90; i++)); do
    if "${compose[@]}" exec -T api php artisan marketplace:readiness >/dev/null 2>&1 &&
      curl --fail --silent --max-time 5 http://127.0.0.1:3302/api/v1/health/ready >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  echo 'API readiness failed' >&2
  return 1
}

rollout_started=false
on_exit() {
  local status=$?
  trap - EXIT
  if ((status != 0)) && [[ "$rollout_started" == true ]]; then
    echo 'Rollout failed; restoring previous service images.' >&2
    API_REVISION="$old_api"
    STOREFRONT_REVISION="$old_storefront"
    DASHBOARD_REVISION="$old_dashboard"
    export API_REVISION STOREFRONT_REVISION DASHBOARD_REVISION
    if [[ "$DEPLOY_API" == true ]]; then
      "${compose[@]}" up -d --no-deps --force-recreate api worker scheduler nginx || true
    fi
    if [[ "$DEPLOY_STOREFRONT" == true ]]; then
      "${compose[@]}" up -d --no-deps --force-recreate storefront || true
    fi
    if [[ "$DEPLOY_DASHBOARD" == true ]]; then
      "${compose[@]}" up -d --no-deps --force-recreate dashboard || true
    fi
    wait_for_url http://127.0.0.1:3302/api/v1/health/ready 5 || true
    wait_for_url http://127.0.0.1:3300/ 5 || true
    wait_for_url http://127.0.0.1:3301/login 5 || true
    echo 'Previous images requested; check public health and database compatibility.' >&2
  fi
  exit "$status"
}
trap on_exit EXIT

if [[ "$DEPLOY_API" == true ]]; then
  "${compose[@]}" pull api
  mkdir -p "$STAGING_BACKUP_DIR"
  chmod 700 "$STAGING_BACKUP_DIR"
  umask 077
  "${compose[@]}" exec -T postgres pg_dump -U books -d books -Fc > "$STAGING_BACKUP_DIR/pre-$RELEASE_REVISION.dump"
  "${compose[@]}" run --rm --no-deps api php artisan migrate --force --no-interaction
  "${compose[@]}" run --rm --no-deps api php artisan db:seed --class=RoleSeeder --force --no-interaction
fi
if [[ "$DEPLOY_STOREFRONT" == true ]]; then "${compose[@]}" pull storefront; fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then "${compose[@]}" pull dashboard; fi

rollout_started=true
if [[ "$DEPLOY_API" == true ]]; then
  "${compose[@]}" up -d --no-deps --force-recreate api worker scheduler nginx
  wait_for_api
fi
if [[ "$DEPLOY_STOREFRONT" == true ]]; then
  "${compose[@]}" up -d --no-deps --force-recreate storefront
  wait_for_url http://127.0.0.1:3300/ 30
fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then
  "${compose[@]}" up -d --no-deps --force-recreate dashboard
  wait_for_url http://127.0.0.1:3301/login 30
fi

# A selective update must leave the other two public services healthy as well.
wait_for_url http://127.0.0.1:3302/api/v1/health/ready 15
wait_for_url http://127.0.0.1:3300/ 15
wait_for_url http://127.0.0.1:3301/login 15
echo "Staging rollout healthy: API=$API_REVISION storefront=$STOREFRONT_REVISION dashboard=$DASHBOARD_REVISION"
