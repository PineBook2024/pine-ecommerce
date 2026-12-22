#!/usr/bin/env bash
set -euo pipefail

test_dir="$(mktemp -d)"
cleanup() {
  # The only recursive deletion is the temporary directory created above.
  [[ "$(realpath "$test_dir")" == /tmp/tmp.* ]] || exit 1
  rm -rf -- "$test_dir"
}
trap cleanup EXIT
touch "$test_dir/staging.env"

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
      case "${*: -1}" in
        aaaaaaaaaaaa|bbbbbbbbbbbb|cccccccccccc) echo "${STAGING_IMAGE_PREFIX}-api:${OLD_REVISION}" ;;
        dddddddddddd) echo "${STAGING_IMAGE_PREFIX}-storefront:${OLD_REVISION}" ;;
        eeeeeeeeeeee) echo "${STAGING_IMAGE_PREFIX}-dashboard:${OLD_REVISION}" ;;
      esac
      ;;
    compose)
      echo "$*" >> "$DEPLOY_TEST_LOG"
      if [[ "$*" == *'pg_dump'* ]]; then echo 'mock backup'; fi
      ;;
    *) echo "Unexpected docker command: $*" >&2; return 1 ;;
  esac
}
curl() {
  if [[ "${FAIL_STOREFRONT:-false}" == true && "$*" == *'127.0.0.1:3300/'* ]]; then return 1; fi
  return 0
}
sleep() { :; }
export -f docker curl sleep

export STAGING_ENV_FILE="$test_dir/staging.env"
export STAGING_BACKUP_DIR="$test_dir/backups"
export STAGING_IMAGE_PREFIX=ghcr.io/pinebook2024/pine-ecommerce
export OLD_REVISION=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
export RELEASE_REVISION=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export DEPLOY_ENVIRONMENT=staging
export DEPLOY_API=false DEPLOY_STOREFRONT=true DEPLOY_DASHBOARD=false
export DEPLOY_TEST_LOG="$test_dir/docker.log"

bash infrastructure/deployment/deploy-selective.sh
grep -q 'pull storefront' "$DEPLOY_TEST_LOG"
grep -q 'up -d --no-deps --force-recreate storefront' "$DEPLOY_TEST_LOG"
! grep -q 'up -d --no-deps --force-recreate api' "$DEPLOY_TEST_LOG"
! grep -q 'up -d --no-deps --force-recreate dashboard' "$DEPLOY_TEST_LOG"

: > "$DEPLOY_TEST_LOG"
export DEPLOY_API=true DEPLOY_STOREFRONT=false DEPLOY_DASHBOARD=false
bash infrastructure/deployment/deploy-selective.sh
grep -q 'pull api' "$DEPLOY_TEST_LOG"
grep -q 'up -d --no-deps --force-recreate api worker scheduler nginx' "$DEPLOY_TEST_LOG"
! grep -q 'up -d --no-deps --force-recreate storefront' "$DEPLOY_TEST_LOG"
[[ -s "$STAGING_BACKUP_DIR/pre-$RELEASE_REVISION.dump" ]]

: > "$DEPLOY_TEST_LOG"
export DEPLOY_API=false DEPLOY_STOREFRONT=true DEPLOY_DASHBOARD=false
export FAIL_STOREFRONT=true
if bash infrastructure/deployment/deploy-selective.sh > "$test_dir/failed.log" 2>&1; then
  echo 'Expected failed storefront readiness to reject the rollout' >&2
  exit 1
fi
[[ "$(grep -c 'up -d --no-deps --force-recreate storefront' "$DEPLOY_TEST_LOG")" == 2 ]]
echo 'Selective rollout and image rollback smoke checks passed.'
