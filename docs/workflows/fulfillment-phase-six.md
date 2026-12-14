# Phase 6 completion report

Date: 16 October 2026. Scope: secure digital delivery, customer libraries, POD architecture with deterministic mock, shipments and fulfillment operations. Phase 7 and seller payouts were not implemented. Live payment restrictions and native digital checkout restrictions remain in place.

Implementation is complete for the local/test architecture. **Production POD integration is BLOCKED: no contracted provider, approved credentials, specification coverage or commercial approval was supplied.** The mock is not a live integration and creates no physical books, carrier shipments or provider charges. Physical Android/iOS device acceptance remains pending.

## Compatibility assessment and initial gates

The existing monorepo already contained Laravel modules, PostgreSQL entitlement/download/POD/shipment tables, Stage 3 private upload validation and malware scanning, Stage 4 independent USD/CAD price resolution, Stage 5 immutable quotes/orders and verified Stripe sandbox capture processing, two Next.js applications and Expo 57. No parallel application tree, duplicate order model or new dependency was introduced.

Before implementation, all 91 existing backend tests passed (1,020 assertions). Existing delivery selected the latest clean master at download time rather than binding the purchased file. POD tables were scaffolded with blocked jobs, without an approved adapter. Phase 5 intentionally did not dispatch delivery. These were the integration points extended for this phase.

Milestones delivered: discovery and additive schema; purchase-bound digital grants; web/mobile libraries; mock POD validation/quote/submission; status, shipping and operations; regression tests and this runbook.

The local development database was backed up to ignored `.tools/phase6-before.dump`, the additive migration applied, and RoleSeeder run. Only the isolated test database was used for migration rollback testing. No production database or provider account was changed.

## Delivered behavior

### Verified payment and item routing

Verified Stage 5 captures dispatch `FulfillOrder` after transaction commit. Duplicate capture events do not dispatch a second effect. A scheduled reconciliation job recovers fulfillment-pending items if queue delivery was interrupted. Each order line is handled independently, preserving seller ownership and immutable monetary snapshots.

The entitlement/print eligibility check requires backend-confirmed payment, no unresolved payment exception, applicable US/CA format rights, published/approved edition and listing, active seller, and no affected-item refund. Stripe orders additionally require the persisted capture fact. Existing historical sandbox-paid grants remain readable under the same ownership, rights and refund checks; this does not enable new client-side sandbox settlement.

Late or disputed captures remain held under Phase 5's rules. No fulfillment code calls seller balance, payout or ledger settlement services.

### Digital grants and gated downloads

Quotes bind approved clean master files to immutable `edition_file_versions`; new grants retain that exact purchase file version, not whatever is uploaded later. PostgreSQL prevents changes to file-version identity. Existing historical grants pin a clean approved version once when accessed; legacy orders missing required delivery facts are held for review rather than silently rewritten.

Each paid digital order item has one unique entitlement. Ownership, paid state, current rights/territory, refund state, revocation and quarantine are checked at link issuance and again at redemption. Links expire after 120 seconds, require the authenticated buyer and a valid server signature, and permit one redemption. Reused or expired links fail. A failed/interrupted transfer can request a fresh link after authorization.

Download events retain customer/version/request IDs, timestamps, result, an HMAC-hashed IP and bounded user-agent summary. Denied issuance is audited without storing signed URLs or private object keys in public payloads. Private objects stay on the configured private disk; gated streams return private/no-store and nosniff headers. Library and seller/customer fulfillment DTOs do not disclose raw storage keys or encrypted addresses. Provider procurement costs remain in internal snapshots/admin responses and are removed from public checkout quote DTOs.

EPUB/PDF and existing individual audiobook files retain Stage 3 MIME/signature, private storage, scan/quarantine and catalog approval checks. Audiobook ZIP packages now validate entry count, expanded size/compression ratio, path traversal, drive paths, symlinks, supported chapter types, audio signatures and bounded JSON metadata. They go through the existing malware scanner before approval. Seller upload controls support ZIP. Existing upload limits remain: 25 MB on mobile and 100 MB through the author website; expanded audio archives are capped at 512 MB.

### Written access and refund policy: phase6-v1

A confirmed refund of any positive amount against a digital line revokes that line's future download access. Unaffected lines in a partially refunded order remain eligible. A verified dispute holds/revokes access across the affected order and flags print cancellation review. Refund requests alone do not claim provider success or revoke access prematurely. Revoked grants are never automatically reinstated by repeated paid events or retries.

Takedown/seller suspension, expired/revoked territory rights and quarantined/revoked file versions deny subsequent authorization and redemption, even for an already issued link. Restoring a revoked grant or changing its purchase version is not exposed as an automatic override; it requires a separately reviewed, audited support procedure. Downloaded external copies cannot be recalled. This phase does not implement DRM, streaming or an in-app reader.

For physical lines, confirmed refunds/disputes set `cancellation_requested` and an actionable exception. They do not assert that printing was cancelled. An authorized operator must reconcile the existing provider request and respect its cutoff. A production/shipped job cannot be blindly cancelled or replaced. Fulfillment facts and payment/refund facts remain separate.

### POD adapter and quotes

`PodAdapter` defines validateProduct, quote, submitOrder, getOrder, cancelOrder, verifyWebhook, mapWebhook and mapStatus. The installed binding is `MockPodAdapter`, guarded by both explicit mock configuration and local/testing environment. Other provider webhook names return 503. No Lulu/Bookvault implementation, account approval, contract access or real-provider API call is claimed.

The deterministic mock validates approved interior/cover assets and bounded sample trim/binding/page-count capabilities. These are test capabilities, not promises about a future provider's catalog. Readiness errors are visible to the authorized seller. Readiness versions change when approved assets or production specifications change.

When mock mode is explicitly enabled, checkout records immutable provider print/shipping cost facts and uses the mock shipping quote in the existing server total. USD and CAD remain separate currencies, with integer minor-unit calculations. Provider print cost is not added a second time to the retail book price and is not a seller payout. Existing tax adapters remain provisional Phase 5 test calculations. Blocked mode preserves sandbox checkout behavior with an explicit warning that no physical shipment will result, then holds the print line in the exception queue.

A paid physical line creates one unique POD order with a stable key `phase6:print:<order_item_id>` and a quantity. Submission rechecks payment, rights, address, quoted asset/spec fingerprint and provider quote expiry. Changed assets or expired quotes require cost review; the service never rewrites a paid order amount or adds a new charge.

The attempt and encrypted submission snapshot are saved before calling the adapter. Unknown outcomes stay `submitting`; recovery first looks up the existing provider ID/idempotency key. It never generates another print request key. The durable mock request ledger proves timeout-after-acceptance recovery without duplicate requests. Provider rejection/address errors and conflicting terminal states remain actionable exceptions.

### Shipping, notifications and operations

Signed raw-body POD webhooks use timestamp HMAC with a 300-second tolerance, payload limits, normalized field validation and unique event IDs/payload hashes. Processing is queued and replay-safe. Submission/cancellation facts and polling results also enter the event ledger. States progress through queued/submitting/accepted/in_production/shipped/delivered; stale events cannot regress them. Contradictions after terminal states produce review exceptions.

Shipments are unique per POD order; tracking events are deduplicated. Tracking URLs are restricted to an HTTPS carrier allowlist. Mock tracking uses clearly labelled synthetic identifiers and no live carrier URL. Status milestones create deduplicated in-app notifications for the buyer and the owning seller. Transactional email/push provider delivery is not configured or claimed; the existing in-app channel is operational and persisted.

Customer order views show per-item digital/print status and shipment timelines. Seller views contain only owned lines and shipments, without full addresses, customer details or another seller's finance. Seller print readiness appears on web/mobile. Admin interfaces provide POD orders/detail/cost facts, exception search/status filters, reasoned version-checked retry/resolve, cutoff-aware cancellation and shipment monitoring.

Resolving an exception closes the operational record; it does not override payment, rights, provider state or grants. Retry requires an open current version and a safe provider state. Successful reconciliation resolves recoverable ambiguity exceptions. A recurring underlying failure reopens its deduplicated exception. Replacements are deliberately not automatic: a rejected/ambiguous/producing request requires operator reconciliation, cancellation/refund review and an explicitly authorized new purchase if needed, avoiding duplicate printing.

## Schema and API mapping

Additive migration: `backend/api/database/migrations/2026_10_16_170845_extend_fulfillment_and_file_versions.php`.

- Added `edition_file_versions`, binding existing `edition_files` identity/checksum/scan information.
- Extended existing `digital_entitlements` with pinned version, grant source and revocation reason; retained unique order-item ownership.
- Extended existing `download_events` with customer, version and privacy-preserving request metadata.
- Extended existing POD providers/products/orders/events with capability/version/readiness, quote, fingerprint, attempt, encrypted request and processing state fields. Existing `pod_events` is the provider event ledger; no duplicate competing event table was created.
- Added `pod_quotes` with independent DECIMAL costs/currency and checkout-quote reference, `fulfillment_exceptions`, `fulfillment_notifications`, and the local/test-only durable `mock_pod_requests` ledger.
- Extended existing shipments/events with POD linkage, safe tracking data, delivery timestamps and unique external event IDs.

Foreign keys, uniqueness constraints and query indexes are in the migration. Normal file-version identity changes/deletes are blocked by a PostgreSQL trigger. The application treats POD cost snapshots as immutable and exposes no mutation endpoint for them. Back up the database, application encryption key and private files together.

Migration rollback/reapplication passed on the test database. Downgrade refuses to collapse multiple POD product versions into the old one-product-per-SKU constraint. Export version history first. A schema rollback removes new operational metadata; use a verified backup for any data rollback and never treat rollback as a business cancellation or refund.

The authoritative request/response schemas, auth, pagination and errors are in `packages/api-contract/openapi.json`; generated types and `fulfillmentClient` are updated. Required routes are implemented:

| Access             | Routes                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Buyer              | `GET /api/v1/library`, `GET /api/v1/library/{id}`, `POST /api/v1/library/{id}/download`                                             |
| Buyer              | `GET /api/v1/orders/{id}/fulfillment`, `GET /api/v1/orders/{id}/shipments`                                                          |
| Gated buyer stream | `GET /api/v1/downloads/{event}` with authentication, signed query and one-use authorization                                         |
| Seller             | `GET /api/v1/seller/orders/{id}/fulfillment`, `GET /api/v1/seller/pod-products`, `POST /api/v1/seller/editions/{id}/pod-validation` |
| Admin              | `GET /api/v1/admin/fulfillment/exceptions`, `POST .../{id}/retry`, `POST .../{id}/resolve`                                          |
| Admin              | `GET /api/v1/admin/pod-orders`, `GET .../{id}`, `POST .../{id}/cancel`, `GET /api/v1/admin/shipments`                               |
| Signed provider    | `POST /api/v1/webhooks/pod/{provider}`; only explicitly configured mock is available                                                |

Buyer routes require active authenticated ownership. Seller routes use existing approved seller context. Admin operations require existing active verified staff/MFA plus `operations.read` and `fulfillment.manage`; RoleSeeder grants the new permission to super_admin, not automatically to financial/catalog roles. Existing CSRF/session/token boundaries remain.

List routes use the Laravel pagination envelope under `data` (20 rows/page). Library supports page/status/q; exceptions page/status/category/q; POD orders page/status; shipments page/status/q. Errors use the existing common error envelope: 401 auth, 403 permission/access/signature, 404 hidden or absent owned resource, 409 stale version/unsafe transition/ambiguous state, 422 input/content, 429 throttling and 503 unavailable provider. Invalid mock webhook signatures return 400; oversized webhook bodies return 413.

Example safe exception action:

```json
{
  "version": 1,
  "reason": "Reconcile the existing provider request before retry"
}
```

## Local operation and configuration

```dotenv
POD_MODE=blocked
POD_MOCK_ENABLED=false
POD_MOCK_WEBHOOK_SECRET=
```

These are safe defaults. To exercise the mock in local/testing only, set POD_MODE=mock, POD_MOCK_ENABLED=true and a unique server-only webhook signing secret of at least 24 characters. Do not commit it. Changing these variables does not enable any production integration. After environment changes, clear cached Laravel configuration and restart workers.

Use the existing installation/runtime setup, then:

```text
php artisan migrate --no-interaction
php artisan db:seed --class=RoleSeeder --no-interaction
php artisan queue:work --tries=5
php artisan schedule:work
```

The scheduler runs fulfillment reconciliation every five minutes alongside existing Phase 4/5 schedules. Monitor failed jobs, payment exceptions and fulfillment exceptions. Persist unknown submissions and retry the same key; do not manually reset IDs to force a print. Webhook events arriving before the provider ID is linked receive a retryable conflict rather than being silently lost.

The mock workflow is exercised by `FulfillmentWorkflowTest`: quote -> verified sandbox capture -> POD submit -> production -> shipped -> delivered, with signed mock events. Configurable test failure injection includes timeout-after-durable-acceptance and address rejection; these are test configuration values, not customer inputs or live provider behavior. Run backend tests from `backend/api` against the isolated test database.

For downloads, configure APP_URL and the native API URL to the same externally reachable API origin/path so the generated signed link can be validated. A physical phone cannot use the workstation's localhost. Private storage and ClamAV must be operational; scanner unavailability keeps new assets quarantined. HTTPS, private S3 policy, encryption key custody and actual device save/share permissions need deployment validation.

## Verification results

- Initial Phase 1-5 regression baseline: 91 passed, 1,020 assertions.
- Full PostgreSQL suite after Phase 6: **105 passed, 1,175 assertions**, including 14 new fulfillment tests.
- SQLite compatibility: **98 passed**, seven PostgreSQL-specific checks skipped; no failures (1,144 assertions).
- Browser acceptance: **19 passed**, including all previous phase flows and new real authenticated private-download, seller readiness and staff queue checks. The real download ran against existing synthetic historical-paid purchase fixtures; no actual Stripe charge was made.
- Final recovery recheck: **14 backend tests / 144 assertions and both Phase 6 browser tests passed** after correcting empty-search validation and checking library detail/list navigation.
- Shared SDK/session/hash suites: **nine passed** across fulfillment, commerce, pricing, mobile lifecycle and upload hashing.
- Workspace ESLint and TypeScript checks passed. OpenAPI types generated successfully.
- Both Next.js production builds passed. Expo Android export passed: **1,346 modules**, approximately 3 MB bundle.
- PostgreSQL migration rollback/reapplication passed on the isolated test database. Pint and repository formatting checks passed.
- Browser evidence: `test-results/phase-six-library.png` and `test-results/phase-six-admin-shipments.png` (ignored local artifacts; rerunning Playwright may replace them).

Tests cover duplicate paid effects, mixed digital/physical multi-seller routing, file pinning, owner separation, one-use/expiry, quarantine, rights revocation, partial/full refund policy, disputes, unsafe/valid audiobook packages, mock timeout recovery, non-regressing duplicate tracking, cancellation cutoff/idempotency, staff MFA/ownership, current exception versions and PostgreSQL file identity immutability. They do not represent real provider certification or physical-device acceptance.

Implementation errors found and corrected included a repeat-test PostgreSQL trigger-function conflict, the existing scanner's `validated` status mapping, Expo style/refresh callback mismatches, React effect lint failures, empty-search validation, detail/list state retention, ZIP download extensions and recoverable provider exception state. Formatting-only warnings in previously edited files were also corrected without changing their behavior.

## Changed source areas

New modules/files: DigitalDelivery LibraryController, EntitlementService and FileVersionService; FileSecurity AudioPackageValidator; Orders FulfillOrder and FulfillmentService; PrintOnDemand contract/MockPodAdapter/PodService/controllers/four jobs; Shipping ShipmentService; fulfillment config/migration/tests; shared fulfillment client; storefront fulfillment views; dashboard fulfillment workspace; mobile fulfillment screens; browser/SDK tests; this report.

Existing extensions: DeliveryService and CatalogUploads; payment capture/dispute and refund-confirm hooks; checkout quote facts/public DTO filtering; AppServiceProvider; RoleSeeder; existing customer/seller/admin/webhook/console route files; API contract/generated types/client exports; Next.js account/portal routes and order components; web/native download controls and seller upload pickers/navigation; environment example; package/CI test scripts. Existing architecture and monetary tables/relationships were retained. Some previously edited sources/docs received formatting-only cleanup.

## Remaining gates and limitations

1. **Real POD integration BLOCKED.** Select and contract one provider; verify US/CA rights, trim/binding/asset requirements, account permissions, quote/create/lookup/track/cancel APIs and signed event support; then implement and certify that adapter. No real provider request or charge was performed.
2. Stripe test-account transaction acceptance remains pending the owner's deferred configuration from Phase 5. Live payments remain hard-disabled; tax, merchant eligibility and app-store policy approval are not asserted.
3. Physical Android and iOS download/save/share, interruptions/backgrounding and actual carrier links need device acceptance. No adb/emulator/device was available; Android bundle export is not a device test.
4. Production private storage/ClamAV, transactional email/push delivery and deployment monitoring need operational configuration and testing. In-app notifications are implemented; external channels are not claimed.
5. Imported orders without purchase-bound file/print facts can be held for review. No automatic paid-snapshot rewrite, entitlement override or duplicate print replacement is provided.
6. Existing dependency advisories and earlier operational deployment gates remain tracked from prior reports. This phase does not certify their remediation.

SDK usage was checked against [Expo 57 FileSystem](https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/) and [Expo 57 Sharing](https://docs.expo.dev/versions/v57.0.0/sdk/sharing/). Production provider documentation and capabilities must be verified after a provider is contracted.
