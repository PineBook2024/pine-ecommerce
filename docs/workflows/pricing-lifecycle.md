# Phase 4 pricing lifecycle and handoff

## Inspection and scope decisions

The Phase 1-3 baseline passed 59 PostgreSQL tests / 596 assertions before changes. Existing catalog revisions, seller membership, verified email, MFA and private upload controls were retained. The repository already had `edition_prices`, append-only `price_history`, SKU `price_version`, and checkout-related legacy coupons. Seller edits previously published immediately, which conflicts with Phase 4's moderation requirement. The compatibility edit endpoint now creates and submits a reviewed revision instead. Existing sandbox checkout, settlement and payouts were not expanded; new promotional coupons have legacy `active=false` so checkout cannot accidentally redeem display-only offers.

Existing conventions win over illustrative folders: Expo Router remains under `apps/mobile/src/app`, Next.js portals keep `[portal]/[[...section]]`, API routes extend `routes/api-v1`, and OpenAPI remains `packages/api-contract/openapi.json`. No duplicate SKU, edition, seller, route tree, price table or package was introduced. No dependency was added. The workspace has no committed source baseline and `.git` is read-only, so milestone changes are reviewable in files rather than new commits.

## Database and monetary policy

Apply the existing migrations first, then `2026_10_16_001458_add_pricing_revisions_promotions_and_sync.php`. A local pre-migration backup was taken at ignored `.tools/phase4-before.dump` and the additive migration was applied to the development database.

- `edition_prices` remains the SKU price table: many historical versions per SKU/currency, one active row enforced by the existing partial unique index, with new version, effective-until and revision FK. Market/channel scopes are not configured in v1; explicit market selection still controls catalog rights eligibility.
- `price_revisions` belongs to a SKU and seller. One open revision per SKU/currency is enforced under the SKU row lock. Draft edits require revision version; creation requires current SKU price-state version. Publication compares the original scoped base-price ID and locks the SKU. A competing published price or stale editor returns 409.
- Existing `price_history.current_price/changed_by` retain their names and now reference the revision, source, reason, approval and effective timestamps. PostgreSQL immutable triggers preserve history and pricing audits. Audit actors, request correlation and before/after summaries are retained; no payment account or secret is included.
- Policies default to independent USD/CAD, minimum 0.01, maximum 99,999,999.99, mandatory approval, no automatic FX and no silent currency fallback. Policies can constrain seller/format scopes in the schema; initial UI edits the two platform currency policies. Compare-at input must match a previously published amount and exceed the proposal; public strike-through claims remain suppressed pending an explicit advertising policy.
- Prices use NUMERIC(12,2), API money strings and integer minor-unit arithmetic. Percentage discounts round half-up to the nearest cent. Explicit string conversion also preserves cents with SQLite's numeric representation.
- `promotions` has many target mappings and an optional coupon. Seller campaigns always remain seller-scoped even when their target is a shared book/category. Coupon codes normalize trim/uppercase and are unique. Preview reads usage counters where available but never reserves or redeems anything; anonymous previews cannot qualify for per-customer-limited campaigns. Actual enforcement/reservations remain a later checkout responsibility.
- `pricing_sync_events` is a durable outbox with a unique publication/campaign version key, delivery attempts, safe error summary and delivery timestamp. Publication writes the outbox in the same transaction as price/history changes.

No interval exclusion extension is required: a SKU lock plus the partial unique index prevents concurrent active periods, while historical effective intervals record each atomic swap. Migration preserves approved amounts and historical rows; legacy source metadata defaults to `legacy`. The SQLite migration explicitly recreates its partial index after table rebuilding.

## State transitions and permissions

Seller draft -> submitted -> independently reviewed -> rejected or active/scheduled. Seller edits cannot publish directly. Scheduled activation rechecks base version, seller/listing/SKU eligibility, price policies and reviewer access; an invalidated schedule is cancelled and audited. Jobs and review retries are idempotent. A reviewer cannot approve their own submission or a seller organization they belong to.

Seller APIs require Sanctum authentication, active verified seller membership, editor/owner/publisher-manager write permission and selected organization ownership. Private foreign SKUs/revisions return 404. Admin actions require active verified staff, MFA and `pricing.review`; policy/platform-promotion writes require `pricing.manage`. RoleSeeder grants review to the existing moderators and both permissions to super_admin; finance roles do not inherit pricing powers. Run `php artisan db:seed --class=RoleSeeder` after migration to reconcile permissions.

Promotions start as drafts, require independent approval, and activate/schedule against UTC timestamps. Start is inclusive; end is exclusive. Priority descending then ID ascending is deterministic. Default is one nonstackable offer; stacking requires explicit admin configuration on every included campaign. Percentage/fixed discounts are capped at remaining base amount and optional max discount. Fixed discounts and monetary caps/thresholds require a currency. Pausing removes eligibility immediately. Editing a paused offer resets approval. Scheduler transitions start/expiry state and audits changes; the resolver independently checks the clock so stale job state cannot extend an expired offer.

## API inventory

All routes use `/api/v1`, existing JSON/error/request-ID envelopes, fixed decimal money strings and bounded pagination. OpenAPI contains the full DTOs and errors.

| Access               | Routes                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Public, display only | GET `/public/books/{slug}/prices`, GET `/public/skus/{sku}/price`, POST `/pricing/preview`                                       |
| Seller reads         | GET `/seller/pricing/skus`, `/seller/skus/{sku}/prices`, `/seller/price-revisions`, `/seller/promotions`                         |
| Seller price writes  | POST `/seller/skus/{sku}/price-revisions`, PATCH `/seller/price-revisions/{id}`, POST `/seller/price-revisions/{id}/submit`      |
| Seller promotions    | POST `/seller/promotions`, PATCH `/seller/promotions/{id}`, POST `/seller/promotions/{id}/pause` or `/cancel`                    |
| Admin review         | GET `/admin/pricing/revisions`, POST `/admin/pricing/revisions/{id}/approve` or `/reject`, POST `/admin/promotions/{id}/approve` |
| Admin policy/audit   | GET `/admin/pricing/policies`, PUT `/admin/pricing/policies/{id}`, GET `/admin/pricing/audit`                                    |
| Platform promotions  | GET/POST `/admin/pricing/promotions`, PATCH `/admin/pricing/promotions/{id}`, POST pause/cancel subroutes                        |
| Compatibility        | PATCH `/seller/skus/{id}/prices` now submits for moderation and requires a reason                                                |

Valid draft example (version must be the latest SKU state):

```json
{
  "currency": "CAD",
  "proposed_amount": "24.99",
  "reason": "Independent Canadian edition pricing",
  "version": 0,
  "effective_at": "2026-11-01T12:00:00Z",
  "change_source": "mobile"
}
```

Submit with `{"version":1}` using the returned revision version. Approve/reject with `{"version":2,"reason":"Reviewed policy and seller scope"}`. A public preview accepts `{"sku_id":1,"currency":"CAD","market":"CA","coupon":"READMORE"}` and ignores client-supplied final amounts. Returned `display_only=true` and `purchasable=false` do not authorize a purchase or app-store digital transaction.

Invalid amounts `"-1.00"`, `"1.999"`, non-string money, unsupported `EUR`, no currency for fixed discounts, invalid UTC windows and out-of-policy proposals return 422. Stale versions/duplicate codes/competing decisions return 409; foreign private records return 404; missing privilege or MFA returns 403. Seller writes and public preview use separately keyed rate limits.

## Interfaces and synchronization

- Next seller `/seller/pricing`, `/seller/books/{listing}/pricing`: SKU/format selection, USD/CAD, old/new amounts, draft edit/submit, UTC schedule and decision history. History and promotion tabs support pagination; promotions support all target types, code/status, currency, caps and limits.
- Next admin `/admin/pricing`: queue/filter, policy issues, old/new comparison, approve/reject reasons, promotions, policy forms and audit view. Privilege checks remain server-side. The existing BFF now forwards PUT and durable price-version headers.
- Expo `/seller/pricing`, `/seller/pricing/history` and `/seller/books/{listing}/pricing`: the same seller capabilities with TanStack queries, focus/foreground refetch, pull-to-refresh, explicit reload after 409, policy feedback and UTC timestamps. Customer book details show canonical amount, promotion badge, unavailable currency, loading/retry/stale feedback and display-only coupon preview. Existing native digital purchasing remains unavailable.
- Next public book/edition pages resolve prices server-side using the same Laravel resolver. Client price displays refetch on focus/visibility and every 30 seconds while visible. The response exposes price version and server priced-at time; no instant push is claimed.
- Base amount cache keys include SKU/currency/market/immutable row/version and live 30 seconds. Eligibility, active row and promotion windows are rechecked on every request, so old immutable cache entries cannot revive a withdrawn listing or expired promotion. JSON APIs/BFFs use private/no-store and Next SSR uses no-store. Old base cache entries expire naturally and cannot be selected after an atomic active-row swap.
- `PricePublished` / `PromotionChanged` are emitted after commit. Durable events queue search/revalidation work with backoff, and a scheduled reconciliation retries undelivered records. Existing Meilisearch indexing contains catalog metadata rather than an authoritative indexed amount; public prices always resolve from Laravel.
- Optional Next server-to-server revalidation is POST `/api/pricing/revalidate`, protected by a timing-safe shared bearer-token check. Configure backend `PRICING_REVALIDATION_URL` and `PRICING_REVALIDATION_TOKEN`, and the matching storefront server-only token. No public client token is required. Without configuration, no-store/refetch remains the consistency mechanism; partial configuration fails and is retried rather than silently accepted.

## Operations and rollback

Run `php artisan migrate --force`, reconcile RoleSeeder, run queue workers and `php artisan schedule:work` locally (production scheduler should invoke `schedule:run` every minute). Due prices activate at the first scheduler/worker pass at or after the requested UTC time; approval checks and reads do not authorize payments. Monitor undelivered `pricing_sync_events`, queue failures, cancelled schedules and approval conflicts. Do not point tests at the development/production database.

The new migration's rollback/reapply was exercised on the isolated PostgreSQL test database. Before rollback, back up the database and export revisions, promotions, audit/outbox data and new history linkage. If this is the latest migration batch, `php artisan migrate:rollback --step=1` removes Phase 4 additions; existing amounts/history stay but their new metadata is lost. Restore the pre-migration backup for a full historical rollback. Never migrate:fresh production or development data.

Physical Android/iOS acceptance, real Redis/Meilisearch failure recovery and deployed revalidation should be verified in the configured environment. No device tooling is installed locally. Prior Phase 3 ClamAV/S3 integration gates and inherited Expo toolchain audit advisories remain. No payment, tax collection, settlement, supplier quote, commission calculation, payout or Phase 5 implementation was added.

## Verification evidence

Final command results and changed-file manifest are recorded below after final verification.

## Phase 4 file manifest

Added:

- `backend/api/app/Modules/Pricing/Actions/ActivateScheduledPrice.php`
- `backend/api/app/Modules/Pricing/Actions/ApprovePriceRevision.php`
- `backend/api/app/Modules/Pricing/Actions/CalculateDisplayPrice.php`
- `backend/api/app/Modules/Pricing/Actions/SubmitPriceRevision.php`
- `backend/api/app/Modules/Pricing/Contracts/PriceRepositoryInterface.php`
- `backend/api/app/Modules/Pricing/Contracts/PriceResolverInterface.php`
- `backend/api/app/Modules/Pricing/Controllers/AdminPriceReviewController.php`
- `backend/api/app/Modules/Pricing/Controllers/PromotionController.php`
- `backend/api/app/Modules/Pricing/Controllers/PublicPriceController.php`
- `backend/api/app/Modules/Pricing/Controllers/SellerPriceController.php`
- `backend/api/app/Modules/Pricing/Events/PricePublished.php`
- `backend/api/app/Modules/Pricing/Events/PromotionChanged.php`
- `backend/api/app/Modules/Pricing/Jobs/ActivateDuePrices.php`
- `backend/api/app/Modules/Pricing/Jobs/ExpirePromotions.php`
- `backend/api/app/Modules/Pricing/Jobs/SyncPricingSurfaces.php`
- `backend/api/app/Modules/Pricing/Models/Coupon.php`
- `backend/api/app/Modules/Pricing/Models/PriceHistory.php`
- `backend/api/app/Modules/Pricing/Models/PriceRevision.php`
- `backend/api/app/Modules/Pricing/Models/PricingPolicy.php`
- `backend/api/app/Modules/Pricing/Models/Promotion.php`
- `backend/api/app/Modules/Pricing/Models/SkuPrice.php`
- `backend/api/app/Modules/Pricing/Policies/PriceRevisionPolicy.php`
- `backend/api/app/Modules/Pricing/Policies/PromotionPolicy.php`
- `backend/api/app/Modules/Pricing/Requests/CreatePriceRevisionRequest.php`
- `backend/api/app/Modules/Pricing/Requests/ReviewPriceRequest.php`
- `backend/api/app/Modules/Pricing/Requests/SubmitRevisionRequest.php`
- `backend/api/app/Modules/Pricing/Resources/PriceRevisionResource.php`
- `backend/api/app/Modules/Pricing/Resources/PublicPriceResource.php`
- `backend/api/app/Modules/Pricing/Services/PriceRepository.php`
- `backend/api/app/Modules/Pricing/Services/PriceResolver.php`
- `backend/api/app/Modules/Pricing/Services/PricingCacheInvalidator.php`
- `backend/api/app/Modules/Pricing/Services/PricingService.php`
- `backend/api/app/Modules/Pricing/Services/PromotionEvaluator.php`
- `backend/api/app/Modules/Pricing/Services/PromotionService.php`
- `backend/api/database/migrations/2026_10_16_001458_add_pricing_revisions_promotions_and_sync.php`
- `backend/api/config/pricing.php`
- `backend/api/tests/Feature/Pricing/PricingWorkflowTest.php`
- `packages/api-client/src/pricing/index.ts`
- `apps/dashboard/src/components/pricing-workspace.tsx`
- `apps/mobile/src/features/seller-pricing/api.ts`
- `apps/mobile/src/features/seller-pricing/components.tsx`
- `apps/mobile/src/features/seller-pricing/hooks.ts`
- `apps/mobile/src/features/catalog/pricing/display.tsx`
- `apps/storefront/src/features/pricing/display.tsx`
- `apps/storefront/src/app/api/pricing/revalidate/route.ts`
- `tests/e2e/phase-four.spec.ts`
- `tests/pricing-client.test.mts`
- `docs/workflows/pricing-lifecycle.md`

Modified:

- `backend/api/app/Modules/Catalog/Services/CatalogService.php`
- `backend/api/app/Providers/AppServiceProvider.php`
- `backend/api/database/seeders/RoleSeeder.php`
- `backend/api/routes/api-v1/public.php`
- `backend/api/routes/api-v1/seller.php`
- `backend/api/routes/api-v1/admin.php`
- `backend/api/routes/console.php`
- `backend/api/.env.example`
- `backend/api/tests/Feature/IdentityContractTest.php`
- `backend/api/tests/Feature/MarketplaceSecurityTest.php`
- `packages/api-contract/openapi.json`
- `packages/api-contract/src/generated.ts`
- `packages/api-client/src/index.ts`
- `apps/dashboard/src/app/[portal]/[[...section]]/page.tsx`
- `apps/dashboard/src/app/[portal]/layout.tsx`
- `apps/dashboard/src/app/api/[...path]/route.ts`
- `apps/dashboard/src/components/catalog-editor.tsx`
- `apps/mobile/src/app/(seller)/seller/[...path].tsx`
- `apps/mobile/src/features/seller-books.tsx`
- `apps/mobile/src/features/screen.tsx`
- `apps/storefront/src/app/api/[...path]/route.ts`
- `apps/storefront/src/app/books/[slug]/page.tsx`
- `apps/storefront/src/app/books/[slug]/editions/[id]/page.tsx`
- `tests/e2e/marketplace.spec.ts`
- `.github/workflows/ci.yml`
- `package.json`
- `README.md`

## Final verification results

| Check                                                                                    | Result                                                                               |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Baseline Phases 1-3 PostgreSQL `php artisan test --compact`                              | 59 passed; 596 assertions before implementation                                      |
| Final PostgreSQL `DB_CONNECTION=pgsql DB_DATABASE=books_test php artisan test --compact` | 75 passed; 835 assertions                                                            |
| Focused pricing feature/security tests                                                   | 16 passed; 209 assertions before the final book-price endpoint assertions were added |
| SQLite `DB_CONNECTION=sqlite DB_DATABASE=:memory: php artisan test --compact`            | 70 passed; 807 assertions; 5 PostgreSQL-only skips                                   |
| Browser `pnpm test:e2e` against final production web builds                              | 15 Chromium tests passed in 1.5 minutes                                              |
| API codegen `pnpm contract:generate`                                                     | Passed; shared SDK uses generated pricing DTOs                                       |
| `pnpm typecheck` and `pnpm lint`                                                         | All seven workspace projects passed                                                  |
| `pnpm build`                                                                             | Both Next.js production builds passed                                                |
| `pnpm test:pricing-client`                                                               | 2 passed: locale/missing-currency formatting and exact string/version transport      |
| `pnpm test:mobile-session` / `pnpm test:catalog-hash`                                    | 2 / 1 passed                                                                         |
| Pint `vendor/bin/pint --dirty --format agent`                                            | Passed after formatting                                                              |
| PostgreSQL migration rollback/reapply                                                    | Passed on books_test; development migration applied after backup                     |
| `php artisan route:list` / `schedule:list`                                               | New pricing routes and all three minute schedules registered                         |

Browser evidence includes author draft/submit, independent MFA-protected admin approval, an already-open customer page refreshing to the same CAD amount and durable version, policy editing through the PUT proxy, audit visibility, authenticated/malformed/unauthenticated revalidation, and the existing Stage 1-3 flows. Retry tests simulate failed revalidation and confirm a durable undelivered event succeeds once and is idempotent. PostgreSQL tests cover unique active-price enforcement, locked/versioned writes, immutable audit/history, scheduling boundaries, reviewer revocation, tenant isolation, all five formats, deterministic discounts, rounding, caps, coupon normalization and no preview redemption. Concurrency is verified through stale-editor conflicts, transactional locking and database uniqueness; a distributed load/parallel-worker stress run was not performed.

Implementation errors found during checks were corrected: the old immediate-publish test assumption, a mocked HTTP retry sequence, SQLite partial-index rebuilding and numeric coercion, a mobile form prop, a browser accessible-label locator, missing BFF PUT/version-header forwarding, and customer context/public-book delegation through the calculation action. No application test failure remains in the reported final PostgreSQL or browser runs. Node color/module-type messages are non-fatal tooling warnings.

Release checklist: configure a real queue/scheduler and optional Redis/search/revalidation services; perform physical Android/iOS acceptance and deployed cache/proxy checks; review inherited dependency advisories and prior scanner/storage operational gates. These are operational acceptance tasks, not implemented payment capabilities. Payment capture, tax charging, settlement, POD cost quotes, commissions settlement, seller payouts and Phase 5 remain outside this delivery.

Local review servers for this session: storefront http://localhost:3140, seller pricing http://localhost:3141/seller/pricing, admin pricing http://localhost:3141/admin/pricing. The local PostgreSQL cluster remains on 127.0.0.1:55433. Server processes and synthetic fixture credentials are local only; no production secret is included in this document.

Final Expo Android export passed: 1,339 modules, approximately 3 MB bundle. Physical-device behavior remains to be verified in the configured test environment.
