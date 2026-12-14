# Phase 8 security checklist

This checklist distinguishes implemented controls from unverified deployment requirements. It is not a penetration-test certificate or approval to launch.

## Implemented and exercised

- [x] Existing active-account, approved seller membership and staff MFA gates retained.
- [x] Content editing/publication, marketing, reports and security observation use explicit permissions.
- [x] Legacy publication endpoints check publication permission; new scoped roles use existing password-confirmed role assignment and token revocation.
- [x] Draft revisions are private; approved PostgreSQL revisions are immutable; writes check versions.
- [x] Content is rendered as text; metadata is escaped; no arbitrary HTML renderer was added.
- [x] Script/protocol-relative marketing destinations are rejected; unsafe legacy banners are excluded.
- [x] Price promotion review, immutable quotes, payment verification and financial approval cannot be bypassed by marketing.
- [x] Report and CSV access is tenant-scoped and currency-isolated; exports omit customer PII and escape formula prefixes.
- [x] Consent defaults off; only the account owner changes it; external marketing is disabled.
- [x] Same-origin BFF write checks and existing CSRF handshake retained, including new PUT support.
- [x] Sensitive form fallback uses POST; no-JavaScript browser acceptance is included.
- [x] API errors hide SQL/stack details; unreadable upstream errors return safe messages.
- [x] Audit redaction is recursive; operational events store route templates, not inputs/query strings/IPs.
- [x] Request correlation, private/no-store responses, nosniff, frame denial, referrer and permissions headers are present.
- [x] Web CSP limits base URLs, object embedding, frames and form actions. It is not a full nonce-based script policy.
- [x] Queue retry-after exceeds worker timeout; heartbeat age and failures are observable through protected endpoints.
- [x] Private data and live financial/provider activation remain gated; staging explicitly disables them.
- [x] Staging URL overrides are cleared to prevent accidentally connecting a copied configuration to a production DB/Redis service.

## Blocking or requiring deployment evidence

- [ ] Fresh Composer/npm advisory checks and remediation review. Current attempts failed because registries were unreachable; no clean audit is claimed.
- [ ] Docker image builds, container scans, base-image digests and third-party action revision review.
- [ ] Actual staging host, isolated secrets, GitHub environment reviewers and host-key verification.
- [ ] Public TLS chain/redirects, secure cookies, exact CORS/stateful origins and trusted proxy configuration.
- [ ] Private bucket/local volume ACLs, encryption-key custody/rotation and object recovery drill.
- [ ] ClamAV live signatures/PING, queue worker and scheduler continuity under restart/failure.
- [ ] Authenticated metric scraping, real alert destinations/on-call, log access controls and retention.
- [ ] Encrypted offsite database backup and tested restore into an isolated environment.
- [ ] Native Android/iOS permissions, backgrounding, download/share, signing and app-store acceptance.
- [ ] Owner-approved policy/legal text, commercial terms, privacy/consent rules and provider eligibility.
- [ ] Independent application/security review and any required penetration/load tests.
- [ ] Explicit owner production launch sign-off. Live payments, automated payouts and production POD each need separate approval and provider validation.

Historical payment/ledger/audit records must never be deleted to clear an alert or force a retry. Use the existing reviewed compensating financial workflows. Restrict test traces/logs; they may contain synthetic account data and should not be published.
