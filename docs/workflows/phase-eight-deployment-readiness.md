# Phase 8 staging and deployment readiness

Assessment: **configuration prepared; remote staging and production launch BLOCKED**. The owner confirmed there is no staging target. No remote deployment was performed. The local workstation lacks Docker; YAML and shell syntax validation does not prove container runtime behavior.

## Prepared assets

- `.github/workflows/ci.yml`: reusable quality checks, PostgreSQL tests, generated contracts, lint/types, web/native builds, browser acceptance and package audits.
- `.github/workflows/staging.yml`: manual main-branch staging deployment gated by quality, repository enable flag and staging environment.
- `infrastructure/deployment/staging.compose.yaml`: isolated PostgreSQL/Redis/private volumes, PHP API, queue worker, scheduler, ClamAV, Nginx and both Next.js apps.
- `infrastructure/deployment/web.Dockerfile`: frozen-lockfile web build and non-root runtime. Existing API Dockerfile now includes GD/mbstring dependencies used by the application.
- `infrastructure/deployment/deploy-staging.sh`: validates staging mode/source revision, backs up existing staging DB, builds, migrates, seeds roles, starts services and checks readiness.
- `infrastructure/deployment/staging.env.example`: names/placeholders only. Real secrets belong outside the repository.
- `infrastructure/monitoring/alerts.yaml`: probes/failed jobs/POD plus worker, scheduler, server error and finance exception alerts.

## Before first remote staging deployment

1. Provision an isolated Linux staging host with Docker Compose, disk capacity, private backup storage and a restricted deployment account. Do not use a production checkout, database, Redis namespace or object volume.
2. Review/pin container image digests and actions for the deployment environment. Run actual image builds/scans. The staging web image retains the build workspace/toolchain; reduce its production runtime contents before a production image review. This was not possible on this workstation.
3. Store staging-only environment values in `<STAGING_ROOT>/staging.env`, mode 600. Generate a unique APP_KEY and database password. Supply real HTTPS APP_URL, storefront/dashboard origins, exact CORS/stateful hosts and secure cookies. Never copy production keys or URL overrides.
4. Configure a TLS reverse proxy to the loopback services: storefront 3300, dashboard 3301, API Nginx 3302. Review trusted proxies and forwarded-header handling; test actual HTTPS cookies and CSRF from the public staging origins.
5. In GitHub set repository variable `STAGING_DEPLOY_ENABLED=true` only after configuration review. Configure staging environment reviewers and the `STAGING_HOST`, `STAGING_USER`, `STAGING_ROOT` variables plus restricted `STAGING_SSH_KEY` and verified `STAGING_KNOWN_HOSTS` secrets. Enable branch protection and require the quality workflow. No credentials should enter chat or source files.
6. Run the complete quality workflow against a committed/pushed revision, including fresh dependency advisories. Audit failure/unavailability is a failed quality gate, not an approval exception.
7. Manually dispatch the reviewed main-branch staging workflow. It archives the exact source SHA and runs the staging-only script. It cannot perform a production launch.
8. Verify worker and scheduler heartbeats, ClamAV and private file handling. Run the role-based browser/API flows against the public staging URLs, including negative tenant/MFA/CSRF cases.
9. Connect authenticated monitoring scrapes and real alert destinations. Exercise a synthetic alert without exposing customer data or credentials.
10. Restore the pre-deployment database backup and private object/version metadata into separate disposable recovery resources. Record integrity/count/constraint and application smoke results. Never restore over production as a routine test.

The script's staging backups use restrictive local permissions; offsite encryption, retention and restore verification remain owner/operator requirements. Persistent Compose volumes must survive release-directory changes. Keep API/web rollbacks schema-compatible and use forward financial corrections. Follow the existing deployment/recovery runbook for incidents; do not run financial migration rollback against posted production journals.

## Runtime gates

`php artisan marketplace:readiness` is read-only apart from temporary private dependency probes. It reports boolean checks and never enables integrations. Core public `/api/v1/health/ready` checks DB/cache/private storage only; privileged `/admin/operations/overview` adds security/heartbeat/ClamAV/migration checks. Production launch remains explicitly blocked even if technical probes pass.

The supplied staging configuration forces `APP_ENV=staging`, debug off, dedicated DB/cache hosts, local private storage, log mail, payments/checkout off, finance sandbox off, payout kill switch on, POD blocked and search integration disabled. Queue retry-after is 180 seconds for a 120-second worker timeout. No demo/customer seeding occurs in staging.

## Current blockers

| Area                | Evidence / remaining action                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Remote staging      | No host/project selected; owner requested configuration only                                                                                |
| Container runtime   | Docker unavailable locally; build/Compose/smoke remain unexecuted                                                                           |
| Dependencies        | npm audit returned EACCES/unreachable registry; Composer audit could not reach Packagist; retry in an approved network and resolve findings |
| Background/scanning | Local ClamAV and scheduler/worker heartbeats absent; readiness correctly fails                                                              |
| Public network      | TLS/proxy/DNS/cookie/CORS acceptance not performed against a staging domain                                                                 |
| Recovery            | Dev pre-migration dump exists; encrypted offsite DB/private-object restore still requires evidence                                          |
| Monitoring          | Metrics/alert definitions implemented; external scraper/on-call destinations not configured                                                 |
| Native              | Android export/type/lint checked; real Android/iOS device and signing tests pending                                                         |
| Provider/legal      | Existing payment, payout and POD eligibility/credentials/approval gates remain blocked                                                      |
| Launch              | Owner security/legal/operational sign-off and explicit production approval absent                                                           |

Review [the security checklist](../qa/phase-eight-security-checklist.md) and [implementation report](phase-eight-implementation.md) before approving any release. No production launch command or automatic live-integration switch is provided by this phase.
