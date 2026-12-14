# Data model

The migrations are the executable schema/data dictionary. `2026_10_15_000001_create_marketplace.php` defines identity organizations and rights, catalog/contributors/editions/SKUs/prices, carts/orders/payment/refunds, ledger and delivery, fulfillment, CMS/promotions/reviews/support/audit. Spatie's published migration owns role/permission pivots; Sanctum owns token storage. Laravel's base migrations own users/password resets/queue/cache tables.

`2026_10_15_000002_harden_financial_history.php` adds sealed journal transactions, payload hashes, unique reversals, immutable order snapshots, financial checks and foreign-key indexes. PostgreSQL runs in UTC and uses `timestamptz`, decimal money, FK restrictions and a deferred single-currency balance constraint. Application calculations use integer cents without floating point.

Tenancy: seller_members links users to organizations. A listing belongs to exactly one seller; an SKU belongs to a listing and edition; each order item snapshots its seller/edition/price. Seller order reads select item and safe order fields without customer account/address/payment data.

Catalog title and edition identity are separate from seller listings. New seller submissions create a draft title and owned listing. Fine-grained publisher teams and independently managed competing listings for one shared title need the unresolved editorial governance decision before exposing shared-title writes.

Deletion: financial references use restrict semantics and immutable history triggers; controllers do not expose destructive financial deletion. Corrections append reversals/audit events. Rights evidence, private masters and verification documents are not catalog fields.

Local SQLite tests cover request behavior; PostgreSQL tests are required for database trigger guarantees. Rollback has been exercised on a dedicated disposable PostgreSQL database. Do not rollback production financial history; back up and deploy forward corrective migrations.
