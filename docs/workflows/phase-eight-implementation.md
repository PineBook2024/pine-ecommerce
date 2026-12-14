# Phase 8 implementation report

Delivered against the user's approved key points because the Phase 8 source document was unavailable. No missing document requirements are represented as verified. Phase 8 extends the existing Laravel 13/PHP 8.4, PostgreSQL, Next.js and Expo 57 architecture. Earlier financial, order, catalog and fulfillment relationships were retained.

## Milestones

| Milestone           | Delivered                                                                                                                                                                                                               | State                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| CMS/content         | Versioned drafts, private revision preview, scheduled publication/expiry, archive, restoring an earlier revision as a new draft, SEO metadata and existing policy URLs plus `/pages/{slug}`                             | Implemented and tested                                    |
| Marketing           | Campaign drafts/publication/pause, market/channel/currency/time targeting, existing approved price-promotion references, banners, curated collection membership and own-account consent preferences                     | Implemented; external message delivery disabled           |
| Reporting           | Verified-capture reports by day/book/format/seller, currency/period filters, discounts/tax/refunds/recorded commission/actual seller costs, item pagination and private CSV exports                                     | Implemented and tested                                    |
| Interfaces          | Next.js content/marketing/reporting/monitoring/audit workspaces; storefront public campaigns/content/consent; Expo public content/offers/consent and seller reports                                                     | Implemented; physical-device acceptance pending           |
| Security/operations | Scoped roles, staff MFA, optimistic versions, immutable published revisions, audit redaction, request telemetry, safe errors, headers, credential form POST fallback, dependency probes and worker/scheduler monitoring | Implemented; deployment security sign-off remains blocked |
| CI/CD/staging       | Reusable quality workflow, manual protected staging workflow, isolated Compose configuration, deployment script, backup-before-migration, role seed, smoke/readiness gates and deployment documentation                 | Configuration prepared; no remote deployment performed    |
| Launch assessment   | Security checklist and explicit blockers                                                                                                                                                                                | Production launch blocked                                 |

## Compatibility audit and implementation choices

Existing tables already provided CMS pages, banners, collections and basic marketing/coupon administration. Phase 4 already owned promotion pricing, limits and independent approval. Phase 7 owned financial snapshots, immutable journal, statements and payout controls. These services were reused; a second pricing or financial system was not introduced.

The legacy reports/dashboard checked the old `paid` status, while current captures commonly use `succeeded`. Advanced reports and the retained dashboard/analytics endpoints now recognize persisted verified capture facts. Unpaid/recoverable orders remain excluded from sales totals. Historical capture totals can include subsequently refunded sales, with refunds shown separately; net retail is not a seller settlement figure.

CMS content is intentionally plain text rendered by React/React Native text nodes. No arbitrary HTML/script renderer or rich-text dependency was added. Public APIs choose the effective approved revision; a future draft/publication does not replace the current page early. An expired newest effective revision becomes unavailable rather than silently reviving older terms. An archived page stays unavailable until explicitly republished. PostgreSQL prevents editing/deleting approved revision history. A previous revision can be selected in the editor and saved as a new draft for review/publication.

Banners and collections retain existing IDs and book relationships. Collection publication toggles preserve ordered book IDs. Local destination paths reject protocol-relative/external/script URLs; unsafe legacy banners are filtered on public reads. External image URLs must be HTTPS and are not fetched by the server. Home content is exposed on web and mobile; no private campaign notes or subscriber identity is exposed.

Campaign publication does not approve, activate, recalculate or bypass a price promotion. A linked promotion must already be approved, scheduled/active and currency-compatible. Public campaigns are suppressed when the linked promotion is no longer effective. Existing pricing/coupon UI and quote calculations remain authoritative. Campaign dates are entered as UTC. Optional marketing consent is off by default, user-scoped and auditable; withdrawing it does not stop security/order/service notices. No email/push campaign was sent or enabled.

Reports use integer minor-unit arithmetic and separate USD/CAD datasets. Seller scope comes from active approved membership, overriding any supplied seller ID. Report periods are bounded to 366 days/50,000 items. CSV exports include aggregated day/book/format/seller rows, escape spreadsheet-formula prefixes, omit customer addresses/emails and are private/no-store. Item detail is paginated in the API/UI. Refund/cost figures describe the current recorded position of sales captured in the selected period, not an independently closed historical financial statement. Phase 7 remains the source for financial statements, debt and payout eligibility; missing Phase 7 facts are not invented as fees.

## Database, APIs and source changes

Additive migration: `2026_10_16_215653_extend_content_marketing_and_operations.php`.

- Existing `cms_pages`: version and published revision reference.
- New `content_revisions`: immutable approved body/metadata, editor/publisher references, effective dates and unique page/version.
- Existing banners/collections: optimistic versions; collection membership retained.
- New `marketing_campaigns`: targeting, schedule, promotion reference, publisher, state and version.
- New `marketing_preferences`: one consent record per user, consent/withdrawal timestamps and policy version.
- New `operational_events`: request UUID, route template, HTTP method/status, duration and timestamp; seven-day retention. Request bodies, query strings, IPs, passwords and tokens are not stored here.

Content, Reporting and Operations modules contain the new services/controllers. Existing public/admin/seller/customer routes were extended. OpenAPI and generated types were updated; the shared operations client supplies typed web/native DTOs. Existing legacy CMS POST contracts remain available under the same staff publication controls and now create revision history.

Primary API groups:

- `/admin/content/pages`, page detail/drafts, revision publish and page archive.
- `/admin/content/banners` and `/admin/content/collections`, with versioned updates.
- `/admin/marketing/campaigns`, campaign edit/publish/pause.
- `/marketing/preferences` GET/PUT; authenticated own-account consent only.
- `/seller/reporting/sales` and `/admin/reporting/sales`, plus private `/export`.
- `/admin/operations/overview`, `/audit`, `/events` and authenticated Prometheus `/metrics`.
- `/health/ready`: minimal public core database/cache/private-storage readiness; detailed security/deployment checks remain protected.

New permissions are `cms.publish`, `marketing.manage`, `marketing.publish`, `reports.read` and `security.read`. New scoped roles are content_editor, content_publisher, marketing_manager, analyst and security_admin. Super admin retains full permissions. Existing moderator publishing ability was preserved explicitly; finance admin gains reporting. Access-role changes still require the existing privileged scope, MFA, password confirmation, another target user and token revocation. Sellers cannot call staff report/monitoring/publication endpoints.

Browser forms now explicitly fall back to POST when JavaScript is absent, including credential/MFA forms, so native submission cannot append sensitive form values to URLs. The storefront BFF now supports consent PUT writes and retains same-origin/CSRF checks. Both BFFs and the shared client handle unreadable upstream responses without exposing raw HTML/error details. API exception logs record class, source file/line and request ID, without raw SQL messages or request payloads. Audit metadata is recursively redacted.

## Monitoring and readiness

Request telemetry correlates with existing immutable audit UUIDs. Protected metrics expose failed/queued jobs, oldest job age, quarantined scans, failed webhooks, open finance exceptions, blocked POD jobs, recent server errors and heartbeat age. Alert rules were extended to match these names. A real scrape/probe/alert destination is still required; no alert delivery is claimed.

The scheduler emits its own heartbeat every minute and prunes operational events daily. Queue-loop events emit a worker heartbeat. Database/Redis queue retry-after defaults are now 180 seconds, exceeding the 120-second worker timeout. `php artisan marketplace:readiness` checks dependencies, key configuration, queue timing, ClamAV PING, debug/TLS/cookie settings, disabled live integrations, private disk, applied migrations and heartbeat freshness. It returns failure when checks are incomplete and never activates integrations.

The local assessment confirms core database/cache/private storage access and disabled live integrations, but is **not deployment-ready**: ClamAV and worker/scheduler heartbeats are absent and the release revision is unconfigured. The public core dependency probe returning ready does not certify launch security or provider eligibility.

## Verification record

- Full PostgreSQL regression suite: **140 passed / 1,646 assertions**, covering Phases 1�8. The final focused Phase 8 recheck passed **12 tests / 74 assertions**, including corrected legacy capture totals.
- SQLite compatibility: **130 passed / 1,612 assertions; ten PostgreSQL-specific checks skipped**, no failures.
- Final complete Chromium acceptance: **24 passed**, including all earlier-phase flows and the new CMS publication, campaign/report/monitoring, consent and no-JavaScript credential cases. No failures remained in the stable final run. Evidence: `test-results/phase-eight-monitoring.png` and Playwright results (ignored local artifacts).
- Shared SDK/session/hash tests: **12 passed**.
- Workspace ESLint and TypeScript checks passed; both Next.js production builds passed.
- Expo Android export passed: **1,350 modules**, approximately 3.1 MB. This is not a physical-device test.
- Phase 8 migration rollback/reapplication passed on the isolated PostgreSQL test database; dev migration/role seed ran after `.tools/phase8-before.dump` was created.
- Scheduler registration, YAML parsing for CI/staging/Compose/alerts and Bash deployment-script syntax checks passed. Docker image builds/Compose runtime could not run because Docker is unavailable.
- OpenAPI generation, Pint and repository formatting checks passed. The staging script also rejected an explicit production-mode invocation before any deployment action.

Backend acceptance covers draft privacy, effective dates/expiry, stale writes, archival/history, published-revision immutability, editor publication denial including legacy bypass attempts, campaign targeting/pause/unsafe links, consent isolation, verified capture exclusion/currency segregation/seller context, safe CSV, private MFA monitoring, recursive audit redaction, collection membership preservation, unsafe legacy content filtering and new-role assignment controls.

Corrected implementation issues included the shared `Page` type export collision, incomplete synthetic checkout fixture, campaign approval-field mapping, React render-time clock use, protocol-relative links, collection publication membership preservation, missing storefront PUT proxy support, non-JSON error handling, legacy `paid`-only metrics and native GET fallback on sensitive forms. An initial browser run crossed a rebuild, and interrupting its shared process group stopped its local API; final verification uses separate stable API/web sessions. These interrupted runs are not counted as successful acceptance runs.

## Deployment and release decision

The user confirmed no staging target is available. No remote infrastructure, domain, credentials or production service was provisioned. The delivered staging workflow is manual, main-branch-only and disabled until repository `STAGING_DEPLOY_ENABLED` is set and its GitHub staging environment/host/key/known-host configuration is prepared. It depends on the full quality workflow. Configure required environment reviewers before enabling it.

Staging Compose uses a separate project/database/cache/private-volume namespace, loopback-only application ports, external mode-600 environment configuration, forced local database/Redis hosts and cleared URL overrides. It forces live payments, sandbox checkout, finance execution, payouts and POD off, and uses a log mailer. The script validates its staging-only mode and reviewed revision, backs up an existing staging database before migration, builds services, migrates/seeds roles, starts workers/scheduler and runs readiness/smoke checks. It never runs demo seeding against staging/production.

**Production launch is NOT approved or ready.** Remaining blockers: no remote staging target; Docker/image runtime not exercised; fresh package advisory checks blocked by registry access; no active ClamAV/worker/scheduler here; real TLS/proxy/secure-cookie verification, encrypted offsite restore drill, private-object recovery, monitoring destinations, dependency/image/action digest review, native device/signing/store acceptance and owner security/legal/provider approval. Existing payment, payout and POD eligibility/configuration gates remain unresolved. External marketing delivery/provider/compliance approval is also deferred.

See `docs/qa/phase-eight-security-checklist.md` and `docs/workflows/phase-eight-deployment-readiness.md` for the release checklist and staging steps. No production launch or financial integration activation was performed.

References reviewed: [Laravel 13 deployment](https://laravel.com/framework/docs/13.x/deployment), [GitHub deployment environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) and [Expo 57](https://docs.expo.dev/versions/v57.0.0/).
