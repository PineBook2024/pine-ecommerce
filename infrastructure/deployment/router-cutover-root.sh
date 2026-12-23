#!/usr/bin/env bash
# Run once as user03 with sudo, after all three alternate loopback URLs pass.
set -euo pipefail

site=/etc/nginx/sites-available/pine-ecommerce-staging
enabled=/etc/nginx/sites-enabled/pine-ecommerce-staging
candidate=/home/user04/pine-ecommerce/router/pine-ecommerce-staging.candidate
current=/home/user04/pine-ecommerce/router/pine-ecommerce-staging.current
backup="${site}.before-router-$(date +%Y%m%d%H%M%S)"

[[ "$EUID" -eq 0 ]] || { echo 'Run through sudo'; exit 1; }
[[ "$(readlink -f "$enabled")" == "$site" ]] || { echo 'Unexpected ecommerce Nginx site target'; exit 1; }
[[ -f "$candidate" ]] || { echo 'Reviewed ecommerce candidate config is missing'; exit 1; }
cmp -s "$site" "$current" || { echo 'Ecommerce Nginx config changed since review; aborting'; exit 1; }

for endpoint in \
  http://127.0.0.1:4300/ \
  http://127.0.0.1:4301/login \
  http://127.0.0.1:4302/api/v1/health/ready; do
  curl --fail --silent --show-error --max-time 10 "$endpoint" >/dev/null
done

cp -a "$site" "$backup"
changed=false
restore_on_failure() {
  local status=$?
  trap - EXIT
  if ((status != 0)) && [[ "$changed" == true ]]; then
    echo "Cutover failed; restoring $backup" >&2
    cp -a "$backup" "$site"
    nginx -t && systemctl reload nginx
  fi
  exit "$status"
}
trap restore_on_failure EXIT

changed=true
install -o root -g root -m 644 "$candidate" "$site"
nginx -t
systemctl reload nginx

for endpoint in \
  https://store.pinedigitalhub.com/ \
  https://storeadmin.pinedigitalhub.com/login \
  https://storeapi.pinedigitalhub.com/api/v1/health/ready; do
  curl --fail --silent --show-error --max-time 10 "$endpoint" >/dev/null
done
echo "Ecommerce router cutover passed; original config saved at $backup"
