# State flows and invariants

Seller: pending → approved / returned / rejected; approved → suspended. Application ownership is distinct from approved seller membership. Seller writes require an active verified account and approved organization. Production approval additionally checks payment onboarding.

Listing: draft / returned → pending → approved / returned / rejected. Metadata changes return the book/listing to draft. Submission and approval both validate current territory/format rights, USD/CAD prices, clean digital masters or an approved POD product. Public catalog queries require publication, approved listing and approved seller, even when search results are stale.

Upload: expiring single-use intent → MIME/content validation → private object → pending scan → clean / infected / failed. Consuming the intent prevents concurrent replacement. Master, print, rights and cover roles are distinct. Scanner failures cannot publish content. Queue failures are retained for operations review.

Checkout: server quote → idempotent pending session → sandbox settlement → one paid order → per-seller items → ledger and digital entitlements / blocked POD work. Snapshot prices survive later edits. Native tokens cannot purchase digital goods by changing the submitted channel. Sandbox is local/testing only.

Accounting: balanced single-currency journal → sealed transaction. PostgreSQL prevents mutation of accounts, entries and posted transaction payloads; a sealed transaction cannot accept appended entries. Corrections use a uniquely linked reversal. Seller balances are derived projections. Unknown provider fees, print costs, reserves and tax policies are not fabricated.

Download: active owned entitlement → expiring signed event → authenticated owner redemption → one streamed private file. Expired, replayed and revoked links fail. Refund revokes subsequent access; already exported copies cannot be remotely removed.

Refund: customer full-order request → finance permission + 2FA + password reauthentication → local sandbox reversal → refund line allocations → revoked entitlements → order/payment status history. Real provider refund/dispute and partial-refund policy remains deferred.

POD and payouts: financial records/exception visibility exist, but dispatch/transfer is disabled. No external merchant, printer or automatic transfer is represented as operational before provider-specific integration and financial validation.
