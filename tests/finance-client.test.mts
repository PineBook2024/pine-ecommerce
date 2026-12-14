import { test } from "node:test";
import assert from "node:assert/strict";
import {
  financeClient,
  minorDecimal,
} from "../packages/api-client/src/finance/index.ts";
test("finance client keeps currencies, tenant requests, signed imports and idempotent batch keys intact", async () => {
  const calls: { path: string; options?: RequestInit }[] = [];
  const client = financeClient(
    async <T,>(path: string, options?: RequestInit) => {
      calls.push({ path, options });
      return { data: {} } as T;
    },
  );
  await client.batch("CAD", [2, 3], "approved-dry-run-0001");
  assert.equal(calls[0].path, "admin/payout-batches");
  assert.equal(
    (calls[0].options?.headers as Record<string, string>)["Idempotency-Key"],
    "approved-dry-run-0001",
  );
  assert.deepEqual(JSON.parse(calls[0].options!.body as string), {
    currency: "CAD",
    seller_ids: [2, 3],
  });
  await client.reconcile(
    {
      currency: "USD",
      period_start: "2026-10-01",
      period_end: "2026-10-16",
      source_statement_ref: "trusted-import",
      records: [],
    },
    "authenticated-signature",
  );
  assert.equal(
    (calls[1].options?.headers as Record<string, string>)[
      "X-Statement-Signature"
    ],
    "authenticated-signature",
  );
  await client.earnings("currency=CAD&page=2");
  assert.equal(calls[2].path, "seller/earnings/summary?currency=CAD&page=2");
  await client.retryPayout(4, "Lookup ambiguous transfer first");
  assert.deepEqual(JSON.parse(calls[3].options!.body as string), {
    reason: "Lookup ambiguous transfer first",
  });
  assert.equal(client.statementPath(8), "seller/statements/8/download");
});
test("financial display converts exact minor units without floating point rounding", () => {
  assert.equal(minorDecimal(101), "1.01");
  assert.equal(minorDecimal(-99999999), "-999999.99");
  assert.equal(minorDecimal(0), "0.00");
});
