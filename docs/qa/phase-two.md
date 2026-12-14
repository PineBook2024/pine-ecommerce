# Phase 2 implementation record

## Repository review and plan (before implementation)

The existing pnpm monorepo uses Laravel 13/PHP 8.4, Sanctum 4, Spatie Permission 8, PostgreSQL 18, Next.js 16, and Expo 57. Existing identity features use bearer tokens behind an HttpOnly Next.js proxy cookie. Later-stage catalog/payment code already exists from the previous delivery; it is preserved, not expanded by this phase.

Missing prerequisites/gaps: Phase 2 field names and routes differ from existing ones; memberships have no status; there is no explicit tenant selection; email uniqueness is case-sensitive; SPA session/CSRF configuration and revoked-mobile-session cache cleanup need implementation. Production email, business/provider configuration and native device tooling are unavailable/deferred. Existing dependency audit findings remain recorded in security-findings.md.

File plan: additive migration in backend/api/database/migrations; IdentityAccessController for application lifecycle and context; existing auth controller, middleware, policies, routes and seeders updated in place; OpenAPI schemas/operations and generated types updated; existing mobile services/screens and Next.js portal shells connected. No dependency or folder restructuring.

Migration plan: retain legacy columns for existing records/clients; add and backfill the specified identity fields, foreign keys and queue indexes; add a unique lower(email) index after refusing ambiguous duplicate records. New lifecycle writes populate both representations. Rollback removes only new fields/indexes, retaining pre-existing data. Email casing is normalized; duplicate identities are never merged. A second migration adds membership-user, application-seller and audit-actor lookup indexes.

Test plan: direct HTTP tests for verification, credentials/rate limits, reset expiry/reuse, tenant selection, inactive membership, pending/rejected/suspended access, staff permissions, repeated approvals, sanitized audits and SPA sessions/CSRF. Run existing Laravel regression tests, workspace lint/typecheck/build, browser checks and mobile session tests. Device validation requires a connected device.

## Role matrix

Guest: public browsing. Customer: own account/application. seller_owner: customer plus own approved active membership. seller_member: assigned organization read access. publisher_manager: assigned approved organization operations, no membership administration. catalog_moderator: application review, no finance/access management. finance_admin: finance permission reserved; cannot review sellers. super_admin: audited application decisions/suspension/access management, never implicit tenant membership. Legacy seller/moderator roles remain for compatibility.

Membership status must be active; seller status must be approved; the user must be active and email verified. Neither global seller nor admin roles bypass membership. No new organization/member mutation API is introduced. Approval here grants identity access only, not KYC/payment/provider approval.

## Admin MFA decision

Existing real TOTP enrollment requires password reauthentication, OTP confirmation, token revocation and OTP at subsequent login. Privileged APIs require confirmed MFA and an MFA-authenticated token or session. WebAuthn and one-time hashed recovery codes are future work; no recovery bypass exists. Production privileged launch remains gated on recovery design, replay protection review and operational recovery tests. Never advertise this scaffold as a completed production MFA system.

## Setup and rollback

Use existing README tooling setup, then `php artisan migrate` and `php artisan db:seed --class=RoleSeeder`. DemoSeeder is local/testing only and requires DEMO_PASSWORD; never use it in production. MAIL_MAILER=log is development only. Configure SANCTUM_STATEFUL_DOMAINS, CORS_ALLOWED_ORIGINS (exact origins), SESSION_DOMAIN, SESSION_SECURE_COOKIE and APP_FRONTEND_URL for deployment; no credentials belong in source.

SPA clients obtain /sanctum/csrf-cookie then use credentials and X-XSRF-TOKEN, channel=spa. Native clients use channel=native and SecureStore bearer tokens. Next.js BFF negotiates channel=spa, forwards encrypted Laravel session cookies and XSRF headers server-side, and enforces strict same-origin mutations. AUTH_ORIGIN is server-only and must match the Laravel stateful-domain allowlist. Legacy HttpOnly bearer cookies are accepted only for existing sessions and removed on next login; no bearer value reaches browser JavaScript. Session and bearer authorization both resolve membership from the database on every request.

Back up PostgreSQL before migration. Roll back the latest Phase 2 migration with `php artisan migrate:rollback --step=2` only when both Phase 2 migrations are the latest applied migrations, then deploy the preceding application version. Do not run migrate:fresh against existing data. Resolve any case-insensitive duplicate email accounts manually before migration; no account is silently merged/deleted.

## Delivered changes

- Backend: `app/Modules/Identity/Controllers/AuthController.php`, `app/Models/User.php`, `app/Http/Controllers/IdentityAccessController.php`, existing Seller/Admin/Customer controllers (compatibility only), SellerAccess/PrivilegedAccess/RequestContext middleware, ListingPolicy, AppServiceProvider, bootstrap/app.php, config/cors.php, auth/seller/admin v1 routes, RoleSeeder and DatabaseSeeder.
- Migrations: `2026_10_15_195241_align_phase_two_identity_schema.php` and `2026_10_15_200728_add_phase_two_access_indexes.php`. Legacy columns/routes retained; canonical fields are backfilled. Default seeding now creates roles only, not a test account.
- Mobile: existing API service and auth/seller/account screens; new storage adapter, shared query client and session lifecycle; session bootstrap loading/retry, verified-email application recovery and organization switcher. Token revocation, logout and account/context changes cancel queries, purge cached data and discard responses from previous session revisions.
- Web: both existing API proxies and server session helpers now use Sanctum SPA sessions; application/status forms use canonical fields; dashboard tenant selector and application review actions; explicit access-denied, email-unverified, session-expired and seller-pending recovery routes. Existing later-stage pages were preserved.
- Contracts/tests: OpenAPI JSON and generated TypeScript; PhaseTwoAccessTest, existing IdentityContractTest/MarketplaceSecurityTest expectations updated for request metadata and non-disclosing 404s; Phase 2 browser tests, existing browser cookie assertions, mobile session tests, root test script and CI test step.
- Configuration examples: backend and both web .env.example files. No dependency was added or changed. No live provider was configured.

## Verification evidence (15 October 2026)

| Check                                   | Actual result                                                                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL `php artisan test --compact` | 46 passed, 333 assertions; includes 13 Phase 2 feature/security tests                                                                                |
| SQLite suite                            | Earlier run: 39 passed, 3 PostgreSQL-only skipped; final acceptance run uses PostgreSQL                                                              |
| PostgreSQL rollback/reapply             | Both Phase 2 migrations rolled back and reapplied successfully against isolated books_test; local books_dev migrated without resetting existing data |
| Browser regression                      | All 10 existing/new tests passed; final Phase 2 recovery test added afterward and verified separately                                                |
| `pnpm test:mobile-session`              | 2 passed: revoked/stale token and account/context/logout cache isolation                                                                             |
| `pnpm lint`, `pnpm typecheck`           | All seven workspaces passed                                                                                                                          |
| `pnpm build`                            | Both Next.js production builds passed, including recovery routes                                                                                     |
| `pnpm --filter @books/mobile export`    | Android Hermes export passed, 1,331 modules, 2.9 MB; not an APK/device test                                                                          |
| Prettier / Pint                         | Passed after formatting                                                                                                                              |
| OpenAPI                                 | Generated types deterministic; runtime route matching included in Laravel tests                                                                      |
| Composer audit                          | Passed; no advisories or abandoned packages                                                                                                          |
| pnpm production audit                   | FAILED: 2 high, 2 moderate, 0 critical; unchanged Expo toolchain findings in security-findings.md                                                    |
| Device validation                       | Pending: adb/Android SDK unavailable; no native device validation claimed                                                                            |

Browser evidence is produced in ignored test-results/ (traces retained for failures). A cookie double-encoding failure and a legacy bearer-only token assumption were found and fixed; final session persistence, role guards, logout and tenant switching passed. A transient typecheck failure caused by concurrent build regeneration of .next/types was resolved by running typecheck after the completed build. Security registry requests required network-enabled execution; both audit scans then completed, with the npm findings above left visible.

## Remaining gates

- Resolve or formally disposition the npm dependency advisories before release; CI retains the audit gate.
- Validate SecureStore, cold start, role switching and revoked-token behavior on an actual Expo development build/device. JavaScript tests/export are not a substitute.
- Configure production email, exact HTTPS origins/stateful domains, session cookie security and deployment-specific AUTH_ORIGIN. The development agreement version is not a production legal agreement.
- Admin TOTP works and is tested; recovery codes/WebAuthn and a reviewed operational recovery/replay policy remain production-readiness work. There is no recovery bypass.
- Provider KYC, bank/payment onboarding and provider credentials remain deferred as requested. Identity approval does not attest to KYC or commercial readiness.
- Changes remain local/uncommitted. This repository began with all project files untracked, so there is no committed Stage 1 baseline for a reliable git diff; no commit, merge, publication or deployment was performed.
- Phase 3 is not started by this delivery. Previously existing later-stage files were preserved and regression-tested; no catalog/pricing/payment functionality was added.
