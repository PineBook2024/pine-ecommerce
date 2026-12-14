# Phase 5 completion report � 16 October 2026

Phase 5 implements the cart, checkout quote, pending order, Stripe sandbox payment, webhook, reconciliation and refund workflows in the existing Laravel, Next.js and Expo architecture. Phase 6 has not been started. Live payments are hard-disabled. Real Stripe acceptance remains pending account configuration, as requested by the owner.

## Repository review and prerequisites

Reviewed the existing identity, seller permissions, catalog moderation, secure file and pricing modules before implementation. The preexisting regression tests passed. Existing internal checkout code could immediately simulate settlement and create ledger/delivery records; public checkout entry points now use the new server-authoritative flow. The retired customer sandbox-confirm endpoint returns 410, and the old sandbox payment webhook is disabled. Historical fixture services and historical refund compatibility remain for existing data and tests; new Stripe orders do not invoke settlement, payout, POD or digital-delivery handlers.

The existing PostgreSQL development database was backed up to the ignored `.tools/phase5-before.dump` before migration. The new migration was applied, role permissions seeded, and rollback/reapplication checked on the isolated test database. No dependencies were added.

Missing operational prerequisites remain: Stripe test account keys and endpoint signing secret, actual Stripe CLI/dashboard event delivery, selected production tax/shipping services, merchant-country/provider eligibility, finalized tax/refund/commercial policies, app-store policy approval, and native device acceptance. Existing private storage, malware scanning and search deployment gates still need operational validation. Previously recorded dependency advisories remain outside this implementation; this report does not certify their resolution.

## Completed implementation

- Guest and authenticated carts, guest token hashing, HttpOnly web guest cookies, native secure storage, absolute quantity changes, same-market/currency merging, unavailable-item visibility and server-side quantity limits.
- Independent USD/CAD prices from the Phase 4 resolver, promotions/coupons, immutable encrypted quotes, integer minor-unit arithmetic, explicit billing/shipping location, quote expiry, version checks and mandatory confirmation.
- Multi-seller orders with immutable item economics and encrypted shipping snapshots. Customers see their own orders; sellers see only their own lines and gross amounts, without other sellers' lines or customer addresses. Seller totals are not payout balances.
- Durable checkout and provider idempotency, persisted payment attempts, hosted Stripe test Checkout Sessions, server status polling, cancellation, timeout recovery and scheduled reconciliation.
- Raw-body Stripe signature verification with timestamp tolerance, replay-safe event storage, queued processing, duplicate/out-of-order handling, exact currency/amount validation and visible payment exceptions. Client redirects never mark an order paid.
- Partial/full refund requests, item allocations, permission/MFA-protected approval, provider submission/retry, pending balance reservations and immutable capture/refund financial events. Unknown provider results remain recoverable and never become optimistic success.
- Customer Next.js cart/quote/payment/result/order/refund screens; seller order views/export; admin order/payment/refund/exception/settings interfaces.
- Expo cart, quote, physical hosted payment, recovery, order/refund and seller-order screens. Native digital and mixed checkout are blocked by both UI and API pending policy decisions.
- Shared OpenAPI definitions and generated types, typed commerce SDK, route contract checks, API feature/security tests, SDK tests and browser acceptance coverage.

Guest browsing, carts, quotes and sign-in merge are supported. Starting payment requires a verified signed-in account; anonymous payment is not enabled. Tax and shipping adapters are explicit provisional local/test implementations and fail closed when unconfigured. They are not production tax calculations or carrier quotes.

## Main source locations

- `backend/api/database/migrations/2026_10_16_162830_add_commerce_quotes_payments_and_refunds.php`
- `backend/api/app/Modules/Cart`, `Checkout`, `Payments`, `Refunds`, `Orders`
- `backend/api/config/commerce.php`, `app/Providers/AppServiceProvider.php`, module route files and `database/seeders/RoleSeeder.php`
- `packages/api-contract/openapi.json`, `packages/api-contract/src/generated.ts`, `packages/api-client/src/commerce/index.ts`
- `apps/storefront/src/features/commerce/views.tsx` and existing storefront route/BFF files
- `apps/dashboard/src/components/commerce-workspace.tsx` and existing portal routes
- `apps/mobile/src/features/commerce/screens.tsx`, existing catchall routes and storage/API services
- `backend/api/tests/Feature/Commerce/CommerceWorkflowTest.php`, `tests/e2e/phase-five.spec.ts`, `tests/commerce-client.test.mts`

The migration extends existing carts, checkout sessions, orders, payments and refunds. It adds quote/items, attempts, promotion/coupon reservations and redemption tracking, financial events, commerce idempotency and versioned settings. PostgreSQL constraints and append-only triggers protect economic snapshots and history. Quote and address snapshots are encrypted with the application key. Back up that key securely along with the database.

Rollback is not a business-data undo operation. Export guest carts and repeated coupon/customer usages before downgrading; the migration refuses incompatible downgrade data rather than dropping it silently. Restore from a verified backup if a deployed data rollback is required.

## API operation and security

The versioned API contract is the authoritative route/payload inventory. Main operations are cart read/update/merge; checkout quote creation/read; session creation, payment start, status and cancellation; customer orders/refund requests; scoped seller orders/summary/export; admin payments, exceptions, reconciliation, refunds and settings; and the Stripe webhook.

Money is represented as decimal strings at the API boundary. Clients submit SKU/quantity, explicit currency/market and location, then a quote ID. They do not submit trusted prices or payment success flags. Checkout creation, provider calls and refunds retain stable idempotency keys on retry. HTTP 409 means refresh a conflicting cart/price/version; 410 means expired or retired; 422 means invalid input; 403 covers ownership/policy/permission gates; 503 means a provider or required adapter is unavailable. Unknown payment outcomes must be recovered, not replaced with a new attempt key.

Web browser writes retain the existing CSRF/origin boundary and HttpOnly authentication. Mobile requests use the existing token boundary. Admin mutations require the existing staff MFA plus granular permissions. No card numbers/CVV are collected or stored by the marketplace. Hosted payment URLs and quote/address snapshots are protected at rest; event storage contains normalized provider identifiers/status/amount rather than raw customer payloads.

## Sandbox configuration and acceptance still required

Set server environment values through the existing secret management process; never commit credentials:

```dotenv
COMMERCE_SANDBOX_ENABLED=true
STRIPE_TEST_SECRET_KEY=<Stripe test secret or restricted test key>
STRIPE_TEST_WEBHOOK_SECRET=<endpoint signing secret>
COMMERCE_RETURN_URL=http://localhost:3000/checkout/result
COMMERCE_TAX_ADAPTER=test
COMMERCE_SHIPPING_ADAPTER=test
COMMERCE_TEST_TAX_BPS=0
COMMERCE_TEST_SHIPPING_MINOR=500
```

Sandbox operations are restricted to local/testing environments and test keys/objects. The API version defaults to `2025-02-24.acacia`. `live_enabled` and `native_digital_enabled` remain false in code; the settings API cannot enable them. Use the actual local storefront/API ports when configuring redirects and webhook forwarding. The example rates are test fixtures only.

Run migrations and `RoleSeeder`, clear cached configuration after changing environment values, run a database queue worker and scheduler. The scheduled jobs expire unused checkouts, reconcile unresolved payments and retry received events. Monitor failed jobs and the admin exceptions interface; payment/refund recovery uses existing provider identifiers and stable request keys.

With the owner's Stripe test account configured, complete these acceptance checks: physical test-card success and decline; delayed webhook and browser abandonment; duplicate/out-of-order events; provider timeout recovery; expired/cancelled sessions; captured amount/currency mismatch; full/partial refunds and retries; and comparison of Stripe dashboard amounts against immutable order/financial events. Capture the real provider references as evidence. This session used the guarded fake gateway and HTTP mocks for automated verification; no actual Stripe charge or refund was performed.

## Validation and fixes

- Full PostgreSQL suite: 91 tests passed, including prior-phase regressions and Phase 5 coverage.
- SQLite compatibility: 85 passed, six PostgreSQL-specific checks skipped, no failures.
- Shared client/security/hash tests: seven passed across commerce, pricing, session lifecycle and upload hashing.
- Workspace TypeScript checks and ESLint passed; OpenAPI types regenerated.
- Both Next.js production builds passed.
- Expo Android bundle export passed (1,344 modules). A device/emulator run remains pending; Android tools are not installed here.
- Migration rollback and reapplication passed on the isolated PostgreSQL test database.
- Browser suite: all 17 Chromium acceptance tests passed, including Phase 2–4 regression flows and the new Phase 5 checks.

Resolved implementation issues included stale quote/cart checks, ambiguous provider timeout recovery, payment-state regression during webhook races, refund allocation balances, persistent event-attempt accounting and Stripe's minimum session-expiry window. The repeated browser pricing test encountered an already pending test revision; setup now rejects only its specifically identified synthetic revision through the existing MFA-protected moderation API before repeating the test. Moderation rules remain enforced.

## Reference documentation

Implementation references: [Stripe Checkout creation](https://docs.stripe.com/api/checkout/sessions/create), [webhook signatures](https://docs.stripe.com/webhooks/signature), [idempotency](https://docs.stripe.com/api/idempotent_requests), [refund creation](https://docs.stripe.com/api/refunds/create), and [Expo 57 WebBrowser](https://docs.expo.dev/versions/v57.0.0/sdk/webbrowser/). Before changing native digital payment behavior, review the applicable [Apple guidelines](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase) and [Google Play payment policy](https://support.google.com/googleplay/android-developer/answer/9858738) for the actual app, market and product. This implementation does not assert eligibility or policy approval.
