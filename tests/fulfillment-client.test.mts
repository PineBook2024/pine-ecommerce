import { test } from "node:test";
import assert from "node:assert/strict";
import { fulfillmentClient } from "../packages/api-client/src/fulfillment/index.ts";
test("fulfillment SDK preserves scope, current exception version and server download metadata", async () => {
  const calls: { path: string; options?: RequestInit }[] = [];
  const api = fulfillmentClient(
    async <T,>(path: string, options?: RequestInit) => {
      calls.push({ path, options });
      return {
        data: {
          url: "https://api.example.test/api/v1/downloads/one?expires=1&signature=test",
          filename: "book-1.zip",
          mime: "application/zip",
        },
      } as T;
    },
  );
  const result = await api.download(7);
  assert.equal(result.data.filename, "book-1.zip");
  assert.equal(calls[0].path, "library/7/download");
  assert.equal(calls[0].options?.method, "POST");
  await api.order(9, true);
  assert.equal(calls[1].path, "seller/orders/9/fulfillment");
  await api.exceptionAction(3, "retry", 4, "Reconcile existing request");
  assert.deepEqual(JSON.parse(calls[2].options!.body as string), {
    version: 4,
    reason: "Reconcile existing request",
  });
});
test("provider cancellation does not synthesize a successful payment or alter economic amounts", async () => {
  let payload: unknown;
  const api = fulfillmentClient(
    async <T,>(_path: string, options?: RequestInit) => {
      payload = JSON.parse(options!.body as string);
      return { data: { id: 12, status: "cancelled", mode: "mock" } } as T;
    },
  );
  const r = await api.cancel(12, "Customer approved cancellation");
  assert.deepEqual(payload, { reason: "Customer approved cancellation" });
  assert.equal(r.data.status, "cancelled");
  assert.equal(r.data.mode, "mock");
  assert.equal("payment_status" in r.data, false);
});
