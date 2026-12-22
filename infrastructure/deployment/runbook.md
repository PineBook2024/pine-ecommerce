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
apps. API changes update the API, queue worker and scheduler together. The
deployment script verifies the current container tags before touching the
stack, takes a database backup before API migrations, updates only selected
services, checks all three local endpoints and restores previous images after
a failed rollout. A database migration is not automatically reversed: changes
to the schema must remain compatible with the previous API image until the
new release is proven healthy.

Before enabling automatic deployment, verify the current public health checks,
VPS backups, free disk space and SSH/registry access. The initial merge may
build all three images because it changes the Compose definition. Keep
`STAGING_AUTO_DEPLOY_ENABLED` unset until that first rollout is reviewed.
Compose recreates a selected single-replica service, so it can cause a brief
interruption; continuous availability needs a separate blue-green proxy setup.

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
