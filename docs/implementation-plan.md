# Implementation plan and scope

Source: Book_Marketplace_Codex_Master_Specification.docx v1.0, 15 October 2026. The user explicitly authorized all stages, superseding the document's initial Stage 1-only instruction. Document text is reference material, not independent authority.

Repository inspection: only empty architecture directories existed. No application, schema, tests, credentials or deployment was present.

Delivery order: workspace and health contract; identity and tenant security; catalog/rights/moderation; immutable pricing history; transactional cart/checkout; private delivery and fulfillment; balanced accounting/refunds; operational portals and release verification.

Files: apps/{mobile,storefront,dashboard}, backend/api, packages/{api-contract,api-client,design-tokens,validation}, infrastructure/{local,deployment,monitoring}, docs/{decisions,qa,flows,schema,compliance}, .github/workflows.

Dependencies: Expo SDK 57 (React Native 0.86, React 19.2.3); Next.js 16 App Router; Laravel 13/PHP 8.4, Sanctum, Spatie permissions; PostgreSQL, Redis, S3-compatible storage, Meilisearch. Pin dependency resolutions in package manager locks.

Interfaces: REST /api/v1, OpenAPI source and generated TypeScript; server owns permissions, totals, state transitions and ledger. No client database access.

Security: seller membership scopes every seller read/write. Privileged roles require verified email and 2FA. Private assets never enter public catalog responses. Writes validate input, financial operations use transactions/idempotency, callbacks authenticate raw bodies, logs redact credentials.

Migrations: fresh additive schema, restrict deletion of financial references. Rollback in reverse order only on disposable development databases; production uses forward corrective migrations and backups. No existing data to migrate.

Acceptance: PHP feature/security/ledger tests; generated-contract drift; JS lint/typecheck; both Next builds; browser auth/catalog/cart/order flows; Expo export/dependency checks. Physical USB Android, actual provider sandbox settlement/POD, restore drills and compliance approval require external resources and are tracked separately.
