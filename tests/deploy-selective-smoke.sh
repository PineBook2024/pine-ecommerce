#!/usr/bin/env bash
set -euo pipefail

# Git Bash on Windows may expose Python only as `python`; Linux CI has python3.
if ! python3 --version >/dev/null 2>&1; then
  python3() { python "$@"; }
  export -f python3
fi

test_dir="$(mktemp -d)"
cleanup() {
  [[ "$(realpath "$test_dir")" == /tmp/tmp.* ]] || exit 1
  rm -rf -- "$test_dir"
}
trap cleanup EXIT
mkdir -p "$test_dir/router/config"
touch "$test_dir/staging.env"
cp infrastructure/deployment/router/routes.conf "$test_dir/router/config/routes.conf"
printf '%s\n' \
  'proxy_pass http://127.0.0.1:4300;' \
  'proxy_pass http://127.0.0.1:4301;' \
  'proxy_pass http://127.0.0.1:4302;' > "$test_dir/host-site.conf"

docker() {
  case "$1" in
    ps)
      case "$*" in
        *service=api*) echo aaaaaaaaaaaa ;;
        *service=worker*) echo bbbbbbbbbbbb ;;
        *service=scheduler*) echo cccccccccccc ;;
        *service=storefront*) echo dddddddddddd ;;
        *service=dashboard*) echo eeeeeeeeeeee ;;
      esac
      ;;
    inspect)
      if [[ "${2:-}" == --format ]]; then
        case "${*: -1}" in
          aaaaaaaaaaaa|bbbbbbbbbbbb|cccccccccccc) echo "${STAGING_IMAGE_PREFIX}-api:${OLD_REVISION}" ;;
          dddddddddddd) echo "${STAGING_IMAGE_PREFIX}-storefront:${OLD_REVISION}" ;;
          eeeeeeeeeeee) echo "${STAGING_IMAGE_PREFIX}-dashboard:${OLD_REVISION}" ;;
          "${EXISTING_CANDIDATE:-no-candidate}") echo "${STAGING_IMAGE_PREFIX}-storefront:${RELEASE_REVISION}" ;;
          *) return 1 ;;
        esac
      fi
      ;;
    container)
      [[ "${2:-}" == inspect ]] || return 1
      [[ "${3:-}" == "${EXISTING_CANDIDATE:-}" && -n "${EXISTING_CANDIDATE:-}" ]] && return 0
      return 1
      ;;
    compose)
      echo "$*" >> "$DEPLOY_TEST_LOG"
      if [[ "$*" == *pg_dump* ]]; then echo 'mock backup'; fi
      ;;
    exec)
      echo "$*" >> "$DEPLOY_TEST_LOG"
      if [[ "${FAIL_STOREFRONT:-false}" == true && "$*" == *'pine-sf-'* && "$*" == *'wget'* ]]; then return 1; fi
      ;;
    run|update|stop|rm)
      echo "$*" >> "$DEPLOY_TEST_LOG"
      ;;
    *) echo "Unexpected docker command: $*" >&2; return 1 ;;
  esac
}
curl() { return 0; }
sleep() { :; }
export -f docker curl sleep

export STAGING_ENV_FILE="$test_dir/staging.env"
export STAGING_HOST_SITE="$test_dir/host-site.conf"
export STAGING_BACKUP_DIR="$test_dir/backups"
export STAGING_IMAGE_PREFIX=ghcr.io/pinebook2024/pine-ecommerce
export OLD_REVISION=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
export RELEASE_REVISION=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export DEPLOY_ENVIRONMENT=staging
export DEPLOY_API=false DEPLOY_STOREFRONT=true DEPLOY_DASHBOARD=false
export DEPLOY_TEST_LOG="$test_dir/docker.log"

bash infrastructure/deployment/deploy-selective.sh
grep -q 'run -d --no-deps --name pine-sf-' "$DEPLOY_TEST_LOG"
! grep -q 'worker scheduler' "$DEPLOY_TEST_LOG"
[[ "$(python3 infrastructure/deployment/router_state.py get "$test_dir/router/config/routes.conf" storefront)" == "pine-sf-$RELEASE_REVISION:3000" ]]

# A partial retry must leave an already-live storefront alone while updating API.
: > "$DEPLOY_TEST_LOG"
export EXISTING_CANDIDATE="pine-sf-$RELEASE_REVISION"
export DEPLOY_API=true DEPLOY_STOREFRONT=true DEPLOY_DASHBOARD=false
bash infrastructure/deployment/deploy-selective.sh
grep -q 'run -d --no-deps --name pine-api-' "$DEPLOY_TEST_LOG"
! grep -q 'run -d --no-deps --name pine-sf-' "$DEPLOY_TEST_LOG"
unset EXISTING_CANDIDATE

cp infrastructure/deployment/router/routes.conf "$test_dir/router/config/routes.conf"
: > "$DEPLOY_TEST_LOG"
export DEPLOY_API=true DEPLOY_STOREFRONT=false DEPLOY_DASHBOARD=false
bash infrastructure/deployment/deploy-selective.sh
grep -q 'run -d --no-deps --name pine-api-' "$DEPLOY_TEST_LOG"
grep -q 'up -d --no-deps --force-recreate worker scheduler' "$DEPLOY_TEST_LOG"
[[ -s "$STAGING_BACKUP_DIR/pre-$RELEASE_REVISION.dump" ]]
[[ "$(python3 infrastructure/deployment/router_state.py get "$test_dir/router/config/routes.conf" api)" == "pine-ngx-$RELEASE_REVISION:8080" ]]
router_configs=("$test_dir/router/config/"*.conf)
[[ "${#router_configs[@]}" == 1 && "${router_configs[0]}" == "$test_dir/router/config/routes.conf" ]]
[[ -f "$test_dir/router/api-configs/api-$RELEASE_REVISION.conf" ]]

cp infrastructure/deployment/router/routes.conf "$test_dir/router/config/routes.conf"
: > "$DEPLOY_TEST_LOG"
export DEPLOY_API=false DEPLOY_STOREFRONT=true DEPLOY_DASHBOARD=false FAIL_STOREFRONT=true
if bash infrastructure/deployment/deploy-selective.sh > "$test_dir/failed.log" 2>&1; then
  echo 'Expected failed candidate readiness to reject the rollout' >&2
  exit 1
fi
[[ "$(python3 infrastructure/deployment/router_state.py get "$test_dir/router/config/routes.conf" storefront)" == storefront:3000 ]]
grep -q 'rm -f pine-sf-' "$DEPLOY_TEST_LOG"

# A stale Nginx fragment must be rejected before any candidate starts.
cp infrastructure/deployment/router/routes.conf "$test_dir/router/config/routes.conf"
touch "$test_dir/router/config/stale.conf"
: > "$DEPLOY_TEST_LOG"
unset FAIL_STOREFRONT
if bash infrastructure/deployment/deploy-selective.sh > "$test_dir/stale.log" 2>&1; then
  echo 'Expected stray router config to be rejected' >&2
  exit 1
fi
! grep -q 'run -d --no-deps --name' "$DEPLOY_TEST_LOG"
rm "$test_dir/router/config/stale.conf"
echo 'Blue-green storefront, API and rollback smoke checks passed.'
