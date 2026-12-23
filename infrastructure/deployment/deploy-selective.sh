#!/usr/bin/env bash
# Blue-green rollout behind the ecommerce-only loopback router.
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

deploy_root="$(dirname "$STAGING_ENV_FILE")"
router_root="$deploy_root/router"
router_dir="$router_root/config"
router_config="$router_dir/routes.conf"
router_container=book-marketplace-router-router-1
host_site="${STAGING_HOST_SITE:-/etc/nginx/sites-enabled/pine-ecommerce-staging}"
[[ -f "$router_config" && -f "$host_site" ]] || { echo 'Reviewed ecommerce router is missing'; exit 1; }
extra_conf="$(find "$router_dir" -maxdepth 1 -type f -name '*.conf' ! -name routes.conf -print -quit)"
[[ -z "$extra_conf" ]] || { echo "Unexpected router configuration: $extra_conf" >&2; exit 1; }
for port in 4300 4301 4302; do
  grep -Fq "proxy_pass http://127.0.0.1:$port;" "$host_site" || {
    echo "Public ecommerce route to $port is not enabled"; exit 1;
  }
done
docker exec "$router_container" nginx -t >/dev/null

router_state=infrastructure/deployment/router_state.py
old_storefront_target="$(python3 "$router_state" get "$router_config" storefront)"
old_dashboard_target="$(python3 "$router_state" get "$router_config" dashboard)"
old_api_target="$(python3 "$router_state" get "$router_config" api)"

compose_container() {
  local service="$1" container
  container="$(docker ps --filter 'label=com.docker.compose.project=book-marketplace-staging' \
    --filter "label=com.docker.compose.service=$service" --format '{{.ID}}')"
  [[ "$container" =~ ^[a-f0-9]{12,64}$ ]] || { echo "Expected one running $service container" >&2; return 1; }
  printf '%s\n' "$container"
}

target_container() {
  local service="$1" target="${2%%:*}"
  if [[ "$target" == "$service" ]]; then
    compose_container "$service"
  else
    local pattern
    case "$service" in
      storefront) pattern='^pine-sf-[a-f0-9]{40}$' ;;
      dashboard) pattern='^pine-db-[a-f0-9]{40}$' ;;
      *) return 1 ;;
    esac
    [[ "$target" =~ $pattern ]] || { echo "Unexpected $service router target" >&2; return 1; }
    docker inspect "$target" >/dev/null
    printf '%s\n' "$target"
  fi
}

image_revision() {
  local service="$1" container="$2" image revision
  image="$(docker inspect --format '{{.Config.Image}}' "$container")"
  [[ "$image" == "$STAGING_IMAGE_PREFIX-$service:"* ]] || { echo "Unexpected $service image" >&2; return 1; }
  revision="${image##*:}"
  [[ "$revision" =~ ^[a-f0-9]{40}$ ]] || { echo "Invalid $service revision" >&2; return 1; }
  printf '%s\n' "$revision"
}

old_storefront_name="$(target_container storefront "$old_storefront_target")"
old_dashboard_name="$(target_container dashboard "$old_dashboard_target")"
old_storefront="$(image_revision storefront "$old_storefront_name")"
old_dashboard="$(image_revision dashboard "$old_dashboard_name")"
old_api="$(image_revision api "$(compose_container worker)")"
[[ "$(image_revision api "$(compose_container scheduler)")" == "$old_api" ]] || {
  echo 'Worker and scheduler revisions differ'; exit 1;
}
if [[ "$old_api_target" == nginx:8080 ]]; then
  [[ "$(image_revision api "$(compose_container api)")" == "$old_api" ]] || {
    echo 'Legacy API and worker revisions differ'; exit 1;
  }
else
  old_api_name="${old_api_target%%:*}"
  [[ "$old_api_name" == "pine-ngx-$old_api" && "$old_api_target" == *:8080 ]] || {
    echo 'Active API router revision differs from worker'; exit 1;
  }
  docker inspect "$old_api_name" >/dev/null
fi

# A retry of an already active revision is safe and should not reuse a name.
if [[ "$DEPLOY_API" == true && "$old_api" == "$RELEASE_REVISION" ]]; then DEPLOY_API=false; fi
if [[ "$DEPLOY_STOREFRONT" == true && "$old_storefront" == "$RELEASE_REVISION" ]]; then DEPLOY_STOREFRONT=false; fi
if [[ "$DEPLOY_DASHBOARD" == true && "$old_dashboard" == "$RELEASE_REVISION" ]]; then DEPLOY_DASHBOARD=false; fi
if [[ "$DEPLOY_API" == false && "$DEPLOY_STOREFRONT" == false && "$DEPLOY_DASHBOARD" == false ]]; then
  echo 'Selected services already run this revision'; exit 0
fi

export API_REVISION="$old_api" STOREFRONT_REVISION="$old_storefront" DASHBOARD_REVISION="$old_dashboard"
if [[ "$DEPLOY_API" == true ]]; then API_REVISION="$RELEASE_REVISION"; fi
if [[ "$DEPLOY_STOREFRONT" == true ]]; then STOREFRONT_REVISION="$RELEASE_REVISION"; fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then DASHBOARD_REVISION="$RELEASE_REVISION"; fi
export API_REVISION STOREFRONT_REVISION DASHBOARD_REVISION STAGING_ENV_FILE
compose=(docker compose --project-name book-marketplace-staging --env-file "$STAGING_ENV_FILE" -f infrastructure/deployment/staging.compose.yaml)
"${compose[@]}" config --quiet

public_health() {
  local url
  for url in \
    https://store.pinedigitalhub.com/ \
    https://storeadmin.pinedigitalhub.com/login \
    https://storeapi.pinedigitalhub.com/api/v1/health/ready; do
    curl --fail --silent --show-error --max-time 10 "$url" >/dev/null || return 1
  done
}
wait_candidate() {
  local url="$1"
  for ((attempt = 0; attempt < 60; attempt++)); do
    if docker exec "$router_container" wget -q -O /dev/null "$url" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo "Candidate health failed: $url" >&2
  return 1
}
public_health

candidate_api="pine-api-$RELEASE_REVISION"
candidate_api_nginx="pine-ngx-$RELEASE_REVISION"
candidate_storefront="pine-sf-$RELEASE_REVISION"
candidate_dashboard="pine-db-$RELEASE_REVISION"
selected_candidates=()
if [[ "$DEPLOY_API" == true ]]; then selected_candidates+=("$candidate_api" "$candidate_api_nginx"); fi
if [[ "$DEPLOY_STOREFRONT" == true ]]; then selected_candidates+=("$candidate_storefront"); fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then selected_candidates+=("$candidate_dashboard"); fi
for candidate in "${selected_candidates[@]}"; do
  if docker container inspect "$candidate" >/dev/null 2>&1; then
    echo "Candidate name already exists: $candidate" >&2
    exit 1
  fi
done
created=()
router_changed=false
worker_changed=false
backup_router="$router_root/routes.before-$RELEASE_REVISION.bak"

rollback_on_exit() {
  local status=$? candidate router_restored=true
  trap - EXIT
  if ((status != 0)); then
    echo 'Blue-green rollout failed; restoring previous router target.' >&2
    if [[ "$router_changed" == true ]]; then
      if cp "$backup_router" "$router_dir/routes.restore-$RELEASE_REVISION.tmp" \
        && mv "$router_dir/routes.restore-$RELEASE_REVISION.tmp" "$router_config" \
        && docker exec "$router_container" nginx -t \
        && docker exec "$router_container" nginx -s reload; then
        :
      else
        router_restored=false
        echo 'Router restore failed; candidates remain running for immediate review.' >&2
      fi
    fi
    if [[ "$worker_changed" == true ]]; then
      API_REVISION="$old_api"
      export API_REVISION
      "${compose[@]}" up -d --no-deps --force-recreate worker scheduler || true
    fi
    if [[ "$router_restored" == true ]]; then
      for candidate in "${created[@]}"; do
        docker rm -f "$candidate" >/dev/null 2>&1 || true
      done
    fi
    public_health || echo 'Public health requires immediate review.' >&2
  fi
  exit "$status"
}
trap rollback_on_exit EXIT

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

if [[ "$DEPLOY_API" == true ]]; then
  created+=("$candidate_api")
  "${compose[@]}" run -d --no-deps --name "$candidate_api" api
  docker update --restart unless-stopped "$candidate_api" >/dev/null
  mkdir -p "$router_root/api-configs"
  api_conf="$router_root/api-configs/api-$RELEASE_REVISION.conf"
  python3 "$router_state" api-nginx infrastructure/nginx/api.conf "$api_conf" "$candidate_api"
  created+=("$candidate_api_nginx")
  docker run -d --pull=never --name "$candidate_api_nginx" \
    --network book-marketplace-staging_default --restart unless-stopped \
    -v "$api_conf:/etc/nginx/conf.d/default.conf:ro" \
    -v "$PWD/backend/api/public:/var/www/html/public:ro" \
    nginx:stable-alpine
  for ((attempt = 0; attempt < 60; attempt++)); do
    if docker exec "$candidate_api" php artisan marketplace:readiness >/dev/null 2>&1; then break; fi
    sleep 2
  done
  docker exec "$candidate_api" php artisan marketplace:readiness
  wait_candidate "http://$candidate_api_nginx:8080/api/v1/health/ready"
fi
if [[ "$DEPLOY_STOREFRONT" == true ]]; then
  created+=("$candidate_storefront")
  "${compose[@]}" run -d --no-deps --name "$candidate_storefront" \
    -e API_URL=http://book-marketplace-router-router-1:8082/api/v1 storefront
  docker update --restart unless-stopped "$candidate_storefront" >/dev/null
  wait_candidate "http://$candidate_storefront:3000/"
fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then
  created+=("$candidate_dashboard")
  "${compose[@]}" run -d --no-deps --name "$candidate_dashboard" \
    -e API_URL=http://book-marketplace-router-router-1:8082/api/v1 dashboard
  docker update --restart unless-stopped "$candidate_dashboard" >/dev/null
  wait_candidate "http://$candidate_dashboard:3000/login"
fi

changes=()
if [[ "$DEPLOY_API" == true ]]; then changes+=("api=$candidate_api_nginx:8080"); fi
if [[ "$DEPLOY_STOREFRONT" == true ]]; then changes+=("storefront=$candidate_storefront:3000"); fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then changes+=("dashboard=$candidate_dashboard:3000"); fi
cp "$router_config" "$backup_router"
next_router="$router_dir/routes.next-$RELEASE_REVISION.tmp"
python3 "$router_state" set "$router_config" "$next_router" "${changes[@]}"
mv "$next_router" "$router_config"
router_changed=true
docker exec "$router_container" nginx -t
docker exec "$router_container" nginx -s reload

if [[ "$DEPLOY_API" == true ]]; then
  worker_changed=true
  "${compose[@]}" up -d --no-deps --force-recreate worker scheduler
fi
public_health

# Keep the legacy API/Nginx for any older web container that still uses it.
# Give the router's old Nginx workers time to drain in-flight requests before
# stopping an old app. The new release is already live during this wait.
sleep 125
# Previous web candidates remain stopped and can be started for manual rollback.
if [[ "$DEPLOY_STOREFRONT" == true ]]; then docker stop "$old_storefront_name" >/dev/null || true; fi
if [[ "$DEPLOY_DASHBOARD" == true ]]; then docker stop "$old_dashboard_name" >/dev/null || true; fi
if [[ "$DEPLOY_API" == true && "$old_api_target" != nginx:8080 ]]; then
  docker stop "${old_api_target%%:*}" "pine-api-$old_api" >/dev/null || true
fi
echo "Blue-green staging rollout healthy: API=$API_REVISION storefront=$STOREFRONT_REVISION dashboard=$DASHBOARD_REVISION"
