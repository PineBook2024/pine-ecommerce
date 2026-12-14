# Delivery status

Source: master specification v1.0, supplied DOCX. The user authorized all stages and then deferred external/business configuration until the end. The repository was initially empty apart from directories.

## Implemented locally

- pnpm monorepo, Next.js storefront/studio, one Expo customer/seller app, Laravel 13 REST API and generated OpenAPI types/shared SDK.
- Sanctum registration/login/logout/reset/verification, Spatie roles, organization membership, scoped listing policy, server-side portal access and privileged TOTP authentication.
- Public catalog/search/filtering/contributors, independent edition/SKU prices, rights evidence, private file intents/quarantine, metadata drafts, submissions and moderation.
- USD/CAD prices with version checks/history; server-authoritative quotes and immutable order price snapshots.
- Mixed-seller local sandbox checkout with idempotent settlement, per-seller order views and digital entitlements.
- One-time expiring authenticated downloads, revocation, native file export code and blocked POD exception records.
- Balanced/sealed immutable ledger, projected seller balances, commissions, full-order sandbox refunds, negative-balance accounting and daily statement reconciliation.
- Seller studio, privileged operational records/actions, sales history, CMS pages/banners/collections, currency coupons, purchaser review endpoints, notifications/mail jobs and support threads.
- CI definition, environment templates, local service definitions, container/Nginx templates, alert templates and recovery guidance.

## Verification evidence

Verified locally on 15 October 2026:

| Check                                   | Result                                                                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL `php artisan test --compact` | **33 passed, 230 assertions**, no skips                                                                                                                                               |
| SQLite test suite                       | **30 passed**, 3 PostgreSQL-specific checks intentionally skipped                                                                                                                     |
| Playwright Chromium                     | **6 passed**: responsive search, purchase/download and cookie protection, seller draft/admin restriction, cross-origin write rejection, price sync, administrator MFA/CMS publication |
| `pnpm lint` and `pnpm typecheck`        | Passed across apps and shared packages                                                                                                                                                |
| `pnpm build`                            | Both Next.js production builds passed                                                                                                                                                 |
| Expo Android export                     | Passed, 1,328 modules / Hermes bundle; no device claim                                                                                                                                |
| OpenAPI generation                      | Deterministic generated types; every documented operation matched a real route                                                                                                        |
| Prettier / Pint                         | Passed                                                                                                                                                                                |
| Route cache                             | Generated and cleared successfully                                                                                                                                                    |
| PostgreSQL migrations                   | Rollback and reapply passed on a disposable test database                                                                                                                             |
| PostgreSQL recovery                     | Custom-format dump restored successfully into a separate database; books/orders/ledger records checked                                                                                |
| Composer validation / audit             | Valid lockfile; no advisories reported                                                                                                                                                |
| pnpm production audit                   | **Failed: 2 high, 2 moderate**, recorded in security-findings.md                                                                                                                      |

Browser tests use synthetic local accounts and write local test records. Production provider/device outcomes are not inferred from these checks. The GitHub workflow, Docker stack, native device smoke tests and cloud deployment have not been executed.

## Acceptance gates still open

| Stage         | Remaining gate                                                                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0 feasibility | Merchant/processor/POD/policies deferred by user; no approval claimed                                                                                                    |
| 1 scaffold    | Physical USB Android launch; Docker services/container build not executed                                                                                                |
| 2 identity    | Production email, operational 2FA recovery/device processes and publisher team policy                                                                                    |
| 3 catalog     | Real scanner/object-store deployment, provider print validation and rights review                                                                                        |
| 4 pricing     | Production floor/cost policy and physical-device refresh verification                                                                                                    |
| 5 commerce    | Actual processor adapter, provider sandbox financial flow, real tax/shipping policy                                                                                      |
| 6 delivery    | Selected POD adapter, production/shipping callback handling and native device export smoke test                                                                          |
| 7 finance     | Real provider fees/costs/holds, automatic eligible transfers, partial-refund/dispute policy and actual statement reconciliation                                          |
| 8 launch      | Dependency findings, real staging/cloud deployment, offsite/private-object recovery, alert routing, accessibility/device/security sign-off and legal/store policy review |

POD webhooks, real payouts and non-sandbox payment providers intentionally return 503. These are disabled integration boundaries, not working merchant integrations. The schemas and operational records do not make their provider-specific implementations complete. The complete production platform is therefore **not yet launch-complete**.

## Scope and assumptions

All external configuration remains deferred as requested. Explicit USD/CAD seller prices are used without implicit currency conversion. Sandbox commission/shipping/tax parameters are development examples. Seller money remains pending until a real reserve/payout policy is approved. CMS policy pages are not legal advice or approved launch policies.

No deployment, real charge, transfer, printer job, app-store submission or physical-device verification has occurred. No secrets are committed. New files remain uncommitted for review.
