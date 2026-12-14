# API contract and clients

Authoritative source: `packages/api-contract/openapi.json` (OpenAPI 3.1). Generate `packages/api-contract/src/generated.ts` using `pnpm contract:generate`. `pnpm contract:check` regenerates types and rejects committed drift in CI. Public catalog/client types import the generated schemas; the SDK centralizes JSON/error handling and token headers. Flexible operational records retain extensible schemas.

All routes are under `/api/v1`. Auth uses Sanctum bearer tokens. Web BFFs exchange login/register responses for secure HttpOnly, SameSite=Strict cookies and never return the bearer token to JavaScript. Mutation requests require a matching Origin. Native tokens are stored in SecureStore; a token issued for native use cannot bypass native digital checkout restrictions using a request field.

Errors: `error.code`, safe `message`, validation `fields`, `request_id`. Public catalog uses a stable ID cursor; owned/admin lists use Laravel pagination nested under `data`. Prices and database money are decimal strings; display formatting does not perform authoritative calculation.

Writes to checkout require `Idempotency-Key` (16–100 alphanumeric/underscore/hyphen characters). Session keys are scoped to the customer and reject changed payloads. Financial effects are transactional. Signed sandbox callbacks require `X-Webhook-Timestamp` within five minutes and `X-Webhook-Signature = HMAC-SHA256(timestamp + '.' + rawBody, SANDBOX_WEBHOOK_SECRET)`. Amount/currency must match the checkout snapshot. Provider event IDs are unique.

Private uploads: create `/seller/uploads/intents`, then POST multipart `file` to the returned owned path. Intents expire and are single use. Only clean private files can satisfy rights/publication/delivery requirements. No public master URL is returned. Library authorization returns a three-minute signed download event; redemption additionally requires the authenticated owner and current active entitlement.

Authorization is independently enforced by the backend. `X-Seller-ID` selects only an approved organization of which the current user is a member. Omitting it chooses an approved membership. Cross-seller reads/writes fail; seller orders omit customer account/address/payment data. Privileged endpoints require the relevant permission, verified active account and MFA token.

Default API examples use localhost and do not contain real provider credentials. Live payment/POD/payout adapters and production policy handling are deferred, as described in the decision records.
