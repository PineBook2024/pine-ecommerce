# Phase 7 completion and operating handoff

Implemented on 16 October 2026. Scope is Phase 7 only. Phase 8 has not started. All money-movement demonstrations use deterministic mocks and synthetic test purchases. No live transfer, bank deposit, connected-account certification or provider approval is claimed.

## Compatibility audit and prerequisites

The existing Laravel 13 / PHP 8.4 API, PostgreSQL database, shared OpenAPI client, Next.js storefront/dashboard and Expo 57 app were inspected before implementation. The pre-change backend baseline passed 105 tests / 1,177 assertions. Earlier authentication, MFA, seller memberships, catalog moderation, versioned USD/CAD pricing, verified capture/refund events, immutable order snapshots, digital entitlements and mock POD/shipping remain the sources for their respective facts.

The earlier ledger contained legacy seller-payable postings and balance projections; payout creation was deliberately blocked. Phase 7 adds a separate `finance:` account namespace to the existing journal tables and retains legacy rows. Legacy totals are never used to authorize new payouts. Purchase facts without an approved Phase 7 policy are quarantined to financial suspense with a review exception; later policies are not retroactively applied. Existing Phase 5/6 payment, refund, POD, shipment and entitlement tables were extended through services, not duplicated.

Unresolved prerequisites remain the legal platform entity, merchant country, approved charge/funds-flow architecture, seller agreements and liability, provider marketplace/connected-account eligibility, settlement countries/currencies, tax responsibilities and live capabilities. The owner's earlier decision to configure commercial services later was retained. No credentials were requested, inserted in source or sent to a provider.

## Completed functionality

- Versioned seller/format/currency percent and fixed commissions, effective windows, min/max amounts, separate approval and immutable purchase calculations.
- Integer minor-unit calculations, half-up commission rounding and deterministic largest-remainder allocation. PostgreSQL decimal storage; no currency conversion or floating-point financial calculation.
- Append-only journals for captures, commission, seller proceeds, tax/shipping liabilities, actual provider/POD costs, availability, reserves, risk holds, debt offsets, refunds, dispute losses, payout reservation, settlement, returns and approved adjustments.
- Derived pending, held/reserved, available, in-transit and debt balances, journal checkpoints and rebuildable projections. Read snapshots/rebuilds acquire the finance transaction lock. Projections never authorize payouts.
- Digital entitlement and physical delivery checks, per-purchase hold policies, actual-cost gates, rolling reserves, manual risk holds and release audit trails.
- Mock connected-account onboarding/capability verification, explicit eligibility reasons, dry runs, signed independent approvals, scheduled execution, daily limits, velocity controls and kill switch.
- Distinct provider transfer and bank payout IDs/states. Durable idempotent requests, timeout lookup, transactional reservations, signed asynchronous events, failed-bank holds, verified returns and account restrictions.
- Confirmed partial/full refund compensation, disputes opened/won/lost, evidence notes, debt after funds leave, and protection against refund/dispute double deduction.
- Authenticated statement imports with checksums; exact provider-ID matching for captures, refunds, disputes, transfers, payouts, returns, fees and POD invoices. Missing, timing, duplicate, currency, fee and invoice variance queues preserve original facts.
- Draft/independently approved compensating adjustments, reviewed reconciliation close and evidence-based finance-exception acknowledgement. Resolving an exception does not change a balance or restore payout eligibility.
- Private seller CSV statements with purchase allocations and journal checkpoint, monthly generation, active-member in-app notifications, authorized downloads, and private checkpoint-bound platform ledger CSV exports.
- Next.js seller earnings charts, USD/CAD/period filters, per-book/format/item breakdown, holds, onboarding, payout history/detail, disputes and statements.
- Next.js staff finance KPIs, rule/policy drafts and approvals, ledger exploration/export, payout dry-run/batches, holds, failures, adjustments, evidence notes, reconciliation and exception review.
- Expo seller earnings, currency/period filters, breakdowns/charts, balances/holds, payout history/detail, mock onboarding, disputes and private statement save/share. Query caches are scoped by session, seller, view, currency and period; downloads reject account/context changes and remove temporary native files.
- OpenAPI schemas/routes, generated TypeScript contracts, shared finance SDK, CI test command and automated backend/client/browser coverage.

## Sandbox accounting policy

No commercial policy is silently approved. Finance users must draft and independently approve the fee/hold/reserve/threshold policy and commission rules. Browser acceptance creates unapproved draft policies only. Test fixtures use a clearly synthetic 20% commission and 10% rolling reserve; these are not approved commercial terms.

The commission basis is quantity � retail unit price minus allocated discount, excluding tax and customer shipping. Fixed commissions apply per copy, then rule min/max and the merchandise basis cap apply. More-specific seller, format and currency rules take precedence. Approved rules are immutable; author new versions in validated nonoverlapping effective windows. Plan finite windows when future changes are expected.

Taxes and customer shipping are platform liabilities in this sandbox design. Actual payment fee liability and actual POD print liability are snapshotted as platform or seller according to the approved policy. Provider shipping invoices debit the platform shipping liability. Actual costs are separate immutable facts; an invoice variance never overwrites a quote or customer price. A changed authenticated fee opens a mismatch instead of replacing the earlier fact. This accounting design still requires business/legal/provider approval before any production implementation.

| Account family                                                                        | Normal side | Meaning                                                       |
| ------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------- |
| cash                                                                                  | Debit       | Sandbox captured/provider cash position; not a banking wallet |
| commission                                                                            | Credit      | Marketplace commission revenue                                |
| tax_liability / shipping_liability                                                    | Credit      | Platform obligations                                          |
| payment_fee_expense / pod_expense / adjustment_expense / dispute_expense              | Debit       | Platform expense/compensation accounts                        |
| financial_suspense                                                                    | Credit      | Captures awaiting purchase-policy attribution                 |
| seller_pending / seller_held / seller_reserved / seller_available / seller_in_transit | Credit      | Separate seller liability partitions per currency             |
| seller_debt                                                                           | Debit       | Recoverable loss offset against future proceeds               |

A verified capture debits cash and credits the economic allocations. Availability, holds and payout reservation move liabilities between accounts without changing captured gross. Bank settlement debits in-transit seller liability and credits cash. A provider transfer alone never posts bank settlement. Uncertain requests retain the reservation. A bank failure does not release a still-funded connected-account transfer; verified return evidence is required. Late/repeated events cannot settle already returned funds again.

Refunds reverse the remaining original allocation proportionally and link to the original sale. Disputes hold attributable proceeds; wins release remaining held amounts and losses post compensating journals. If already-sent funds cannot be deducted, seller debt is recorded. Refund amounts overlapping an already-recognized dispute loss are flagged for provider cash review rather than deducted twice; any additional actual cash loss requires independently approved compensation. A financial dispute win does not automatically restore a Phase 6 revoked entitlement or bypass fulfillment review.

Manual seller credits deliberately enter pending; they are not immediately payout-eligible and need an explicit future availability-policy decision. A partial-refunded/revoked item remains conservatively held for review. These choices avoid silently inventing commercial release terms.

## Database and security controls

The additive migration is `2026_10_16_175045_extend_marketplace_finance.php`. It extends existing ledger/account/payout tables and adds policy, commission calculation, hold/allocation, projection, batch/event, cost-fact, adjustment, dispute/allocation, reconciliation, exception and statement records. Foreign keys and event/reference uniqueness preserve existing relationships.

PostgreSQL enforces immutable posted entries/headers and approved policies/calculations/cost/refund/payout facts. A deferred constraint trigger verifies a sealed header, at least two lines, one matching currency and zero journal imbalance at transaction commit. Existing entry/account ownership and debit/credit constraints remain. The service also validates the account chart, integer sides, ownership and balance before posting. PostgreSQL advisory lock `700070`, ordered seller row locks, immutable approval signatures and provider idempotency keys serialize financial reservations and mutations. The sandbox currently uses one global finance mutex; production throughput/sharding requires design review before activation.

Seller endpoints use the existing approved active membership/context middleware. Staff routes require active verified identity, existing MFA enforcement and `finance.manage`; approval/release/close additionally require `finance.approve`, and execution/retry requires `payouts.execute`. Creators cannot approve their own financial changes. Customer order and quote DTOs omit proprietary financial snapshots. Statements require owned seller access and never expose private storage keys. Bank/KYC details are not collected by the mock.

The existing `/api/v1/webhooks/payments/{provider}` is reused. `mock_payout` requires `X-Payout-Signature: t=<unix>,v1=<hex HMAC-SHA256(timestamp.raw_body)>` with 300-second tolerance and a secret of at least 24 characters. Existing payment-event persistence, payload hashes, duplicate checks, retries and audit pipeline remain authoritative. Stripe dispute events extend that same router; no second payment/webhook system was added.

Signed reconciliation imports require staff authorization and `X-Statement-Signature` over `statement.` followed by canonical JSON containing `source_statement_ref`, `currency`, `period_start`, `period_end`, and `records`. Recursively sort object keys, preserve array order, emit compact JSON with unescaped slashes/Unicode, then use lowercase hex HMAC-SHA256. A trusted importer creates the signature; secrets never belong in a browser. Omitting `records` reads the configured mock adapter. Legacy `period`/`statement_net` reports remain a deprecated compatibility path and cannot affect the new journal or eligibility.

## Configuration and operations

| Setting                    | Default / effect                                                      |
| -------------------------- | --------------------------------------------------------------------- |
| FINANCE_SANDBOX_ENABLED    | false; posting/mock integration requires local or testing environment |
| PAYOUT_MODE                | blocked; only `mock` is implemented                                   |
| PAYOUT_KILL_SWITCH         | true; blocks payout execution                                         |
| PAYOUT_MOCK_WEBHOOK_SECRET | unset; signed mock events/imports require private local configuration |
| finance.live_enabled       | hardcoded false; no environment switch enables live payouts           |
| finance.dual_control       | true; independent finance approval is enforced                        |
| finance.live_gate          | explicit entity/country/provider/funds-flow blocker                   |

Local commercial configuration remains deferred. The new dev migration and role permission seed were applied after creating `.tools/phase7-before.dump`. No data-destructive refresh was run against the dev database. The downgrade refuses to remove a ledger containing Phase 7 account records; export/preservation review is mandatory. Empty-schema rollback/reapplication was tested only on the isolated test database.

Run Laravel's scheduler and the existing database queue worker. `ReconcileFinance` runs every five minutes, retries unposted financial events and ambiguous existing requests, releases policy-qualified balances, queues due independently approved batches and generates missing previous-month statements. Provider request lookups use the existing idempotency key. Monitor failed jobs, finance exceptions, pending financial events, in-transit payouts and unreconciled periods. Statement notices use database notifications only; external delivery is not claimed.

Daily reports are generated through the reconciliation import/adapter endpoint with an explicit period/source reference and reviewed by a separate finance user. Platform exports preserve their checkpoint. No unauthenticated bank-statement ingestion, fuzzy matching, arbitrary balance editor, automatic live debit or silent correction is available.

OpenAPI source: `packages/api-contract/openapi.json`; generated types: `packages/api-contract/src/generated.ts`; SDK: `packages/api-client/src/finance/index.ts`. New modules are Commissions, FinancialLedger, SellerBalances, Payouts, Reconciliation and Disputes, with the existing Ledger module extended and a Finance API controller aggregating read/workflow endpoints. Existing catch-all client routes and folder structure were retained.

## Verification and corrected errors

- Full PostgreSQL suite: **128 passed, 1,548 assertions**, including 23 Phase 7 finance tests and all prior-phase backend regressions.
- SQLite compatibility: **119 passed, nine PostgreSQL-specific checks skipped, 1,513 assertions**, no failures.
- Shared SDK/session/upload-hash suites: **11 passed**.
- Workspace ESLint and TypeScript checks passed without errors or warnings in the final run.
- Both Next.js production builds passed; Expo Android export passed, **1,348 modules**, approximately 3.1 MB bundle.
- Isolated PostgreSQL migration rollback/reapplication and scheduler registration passed. OpenAPI generation and Pint passed.
- Complete Chromium browser acceptance: **21 passed**, including all earlier-phase flows, seller USD/CAD earnings and private statement download, staff self-approval rejection and finance queues. The platform export link was included in the final production build; its stream and permission checks are covered by backend tests.
- Browser evidence: `test-results/phase-seven-seller-earnings.png` and `test-results/phase-seven-admin-exceptions.png` (ignored local artifacts).

Coverage includes duplicate capture, multi-seller mixed formats, immutable commission versions, USD/CAD separation, actual fee liability, actual POD cost variance, holds/reserves and bounded hold release, projection rebuilding, transfer timeout recovery, maker/checker approval, missing accounts, kill switch, verified returns, failed bank payout reservation, late paid events, debt after payout, changed risk before new bank requests, disputes/refunds, forged/stale HMACs, authenticated reconciliation fee mismatch, private statements/notifications, staff exports and a competing PostgreSQL connection proving the financial lock excludes a second worker. Repeated execution verifies a single provider request and settlement effect. This is not a production load or distributed-provider certification test.

Implementation/test failures corrected during this phase: legacy reconciliation API compatibility; deferred-trigger header snapshot timing; canonical import key ordering; SQLite effective-date normalization and decimal comparisons; a missing POD submit step in the cost fixture; multi-source hold over-release; changed-risk payout guard; late settlement after a return; statement notification membership column; test notification filtering; browser currency/money locators; and React cleanup lint warnings. An initial parallel SQLite/PostgreSQL run shared fake-storage fixtures and interfered with a cover test; final database suites ran sequentially and passed. The final checks also cover a confirmed refund overlapping a lost dispute, duplicate dispute-win release, rejected negative journal sides and deferred rejection of an empty currency header. No known failing implementation test remains in the completed final runs.

## Remaining release gates

1. **Live payouts BLOCKED.** Confirm the platform legal entity, merchant and seller countries, charge type, permitted connected-account type, custody/liability, local settlement currencies, contracts, refund/debt terms, tax ownership and written provider eligibility. Then implement/certify a real provider adapter in a separately approved release. The current payout adapter is mock-only, including onboarding and reconciliation provider reads.
2. Stripe test-account payment acceptance still awaits the owner's deferred configuration. Unit/feature workflows use the existing fake sandbox gateway and signed synthetic events; they do not prove a real Stripe Connect transfer or bank payout.
3. Real POD credentials/provider approval and real invoice ingestion remain blocked from Phase 6. Authenticated synthetic invoice imports exercise the accounting architecture without representing production fulfillment.
4. Physical Android/iOS statement save/share, interruption/background handling and seller-context changes need device acceptance. Android export and shared session tests passed; no physical device or emulator was available.
5. Configure private storage, ClamAV, queue/scheduler operation, secret custody and operational monitoring before deployment. Existing dependency advisories and earlier launch gates remain tracked; this phase does not certify their remediation.
6. Commercial commission/fee/hold/reserve/minimum policies remain unapproved until the owner completes configuration. Historical suspense allocations and pending manual credits need explicit finance review; no retrospective purchase rewrite is provided.

Reference documentation reviewed: [Stripe separate charges and transfers](https://docs.stripe.com/connect/separate-charges-and-transfers), [Stripe connected-account payouts](https://docs.stripe.com/connect/payouts-connected-accounts), [Expo 57 FileSystem](https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/) and [Expo 57 Sharing](https://docs.expo.dev/versions/v57.0.0/sdk/sharing/). Real provider eligibility cannot be inferred from documentation alone.
