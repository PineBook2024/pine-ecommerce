# Deployment and recovery runbook

## Automatic updates to the public staging stack

The public `store`, `storeadmin` and `storeapi` domains currently route to the
`book-marketplace-staging` Compose project. They are not a separate production
stack. `ci.yml` checks each `main` push once. With both repository variables
`STAGING_DEPLOY_ENABLED=true` and `STAGING_AUTO_DEPLOY_ENABLED=true`, a passing
push invokes `deploy-selective.yml`; failed quality checks never deploy. The
manual `staging.yml` workflow remains a full-build recovery path and runs its
own quality check. Do not start it for ordinary code updates.

The change planner builds only affected images. Storefront and dashboard have
separate revision tags; shared packages and the pnpm lockfile affect both web
apps. API changes update the API, queue worker and scheduler together. A push
with database migrations or deployment infrastructure changes stops at a
manual-review gate. The blue-green script verifies the current image tags,
backs up the database before an API update, starts new candidate containers on
the private Docker network, checks them, then reloads only the ecommerce
router. The old route and containers remain available during the switch. If a
health check or worker update fails, the script restores the previous route
and image. Migrations are not automatically reversed, so a reviewed schema
change must be compatible with both API versions.

Before enabling automatic deployment, verify the current public health checks,
VPS backups, free disk space and SSH/registry access. The initial merge may
build all three images because it changes the Compose definition. Keep
`STAGING_AUTO_DEPLOY_ENABLED` unset until that first rollout is reviewed.
The automatic path needs the ecommerce-only router and the host port cutover
below. Keep `STAGING_AUTO_DEPLOY_ENABLED` unset until a real candidate switch
and rollback have both been verified. Worker and scheduler restarts can briefly
pause background jobs, while the public API remains on the healthy container.
For the first full rollout, confirm the current `main` quality run is green,
then manually run `Selective public staging deployment` on `main` with
`full_rollout=true`. It builds all three images and uses the same blue-green
script without repeating the quality suite. Verify public health and revision
before setting `STAGING_AUTO_DEPLOY_ENABLED=true` for later pushes.

### Router preflight and one-time host switch

`router.compose.yaml` defines an ecommerce-only router on loopback ports
4300/4301/4302, attached to the staging Docker network. It initially forwards
to the existing storefront, dashboard and API Nginx services. Check all three
ports before changing public traffic. `prepare-router-cutover.py` requires the
three expected host vhosts and produces a candidate whose only changes are the
three proxy ports. `router-cutover-root.sh` checks the candidate and source,
backs up the ecommerce vhost, tests Nginx, reloads gracefully, checks public
URLs and restores the backup if the cutover fails. It must be run by user03 with
sudo because user04 has no host Nginx privileges. Other Nginx vhosts are not
edited. The current router forwards to the original containers; `deploy-selective.sh`
starts private candidates and switches only the selected backend after health
checks. Old original API/Nginx remain running because older web containers may
still use their internal API address. Previous web candidates are stopped after
a successful update, but not deleted; start one before a later manual rollback.
Keep only `routes.conf` in the router's mounted `config` directory; Nginx loads
every `*.conf` file there. Candidate API configs and route backups belong in
separate directories. The deploy script rejects stray router fragments before
starting a rollout.
Review stopped container and image retention periodically to avoid filling disk.

Separate dev, staging and production accounts, databases, object buckets, signing identities and secrets. Deploy the same reviewed revision through staging; never attach a preview to production finance data. `.env.example` files list names, not credentials. Store actual values in the deployment secret manager. The Laravel image is Linux/PHP-FPM and needs the supplied Nginx root/proxy configuration; Next.js apps run as separate Node services. Do not deploy the local PHP development server to production.

Release order: restore-tested backup → migrations on one designated job → API → queue workers/scheduler → web apps → smoke tests → signed native builds. Compile the OpenAPI client with the same revision. Laravel `config:cache` and `route:cache` happen only after environment injection. Set debug off, HTTPS, secure cookies, private object ACLs and exact public URL origins. Configure trusted proxies for the actual hosting environment; never trust arbitrary forwarded headers from the public internet.

Use Redis/Horizon on Linux. Worker timeout 120 seconds must remain below queue retry-after 180 seconds. Scan/search/notification failures go to failed jobs; inspect the reason before retrying. No production payment/POD/payout adapter is active. Enable one only after its own signature/idempotency, timeout, refund, dispute and provider statement tests pass.

Monitoring templates require a real probe/scrape integration before their rules function. Track API liveness and dependency readiness separately, failed jobs, long queue age, quarantined file scans, blocked POD items, reconciliation variance, webhook rejections and database/storage capacity. Correlate error envelopes and audit entries using request IDs. Avoid recording passwords, bearer tokens, signed links or private file contents. Alert destinations/on-call are unconfigured.

Database backup: use `pg_dump -Fc` to encrypted restricted storage, retain a defined schedule, and back up private objects/version metadata as well. Keep encryption keys separately. Test `pg_restore --exit-on-error --no-owner` into a newly created isolated database, validate counts/constraints, then run smoke tests against that isolated environment. Never restore over production as a routine verification step. A local dump/restore into a separate database was executed; offsite encrypted backup scheduling and object-store recovery remain unverified.

Rollback: web/API binaries may roll back only while schema-compatible. Pause workers and disable external writes before incident recovery. Preserve immutable journals and audit history; use forward repairs and reconciliation. Financial duplicates require investigation, not deletion. Re-test callback idempotency before resuming.

Staging credentials and public domains are configured outside this repository. A
separate production stack, native signing and production finance providers are
not configured. Image digests and production image security scans must be
pinned/reviewed before any separate production launch; local Compose tags are
development conveniences.
