import { test } from "node:test";
import assert from "node:assert/strict";
import { commerceClient } from "../packages/api-client/src/commerce/index.ts";
test("commerce transport retains stable session idempotency and never synthesizes payment success", async () => {
  const calls: { path: string; body: unknown; headers: Headers }[] = [];
  const client = commerceClient(
    async <T,>(path: string, options?: RequestInit) => {
      calls.push({
        path,
        body: options?.body ? JSON.parse(String(options.body)) : null,
        headers: new Headers(options?.headers),
      });
      return {
        data: {
          id: "checkout-id",
          status: "payment_pending",
          payment_status: "pending",
        },
      } as T;
    },
  );
  await client.start("quote-id", "stable-idempotency-key-01");
  await client.start("quote-id", "stable-idempotency-key-01");
  assert.equal(
    calls[0].headers.get("Idempotency-Key"),
    calls[1].headers.get("Idempotency-Key"),
  );
  assert.deepEqual(calls[0].body, { quote_id: "quote-id" });
  const status = await client.status("checkout-id");
  assert.equal(status.data.payment_status, "pending");
  assert.equal(calls[2].path, "checkout/sessions/checkout-id/status");
});
test("commerce quotes and refund allocations preserve explicit currency and monetary strings", async () => {
  const calls: { path: string; body: unknown }[] = [];
  const client = commerceClient(
    async <T,>(path: string, options?: RequestInit) => {
      calls.push({ path, body: JSON.parse(String(options?.body)) });
      return { data: {} } as T;
    },
  );
  await client.quote({
    currency: "CAD",
    market: "CA",
    channel: "native",
    billing_location: { country: "CA", region: "ON", postal_code: "M5V 2T6" },
  });
  await client.refund(
    5,
    "Partial refund after review",
    [{ order_item_id: 9, amount: "2.79" }],
    "refund-key-000000001",
  );
  assert.deepEqual(calls[1].body, {
    reason: "Partial refund after review",
    items: [{ order_item_id: 9, amount: "2.79" }],
  });
  assert.equal(calls[1].path, "orders/5/refund-requests");
});
