import { test } from "node:test";
import assert from "node:assert/strict";
import {
  displayMoney,
  pricingClient,
} from "../packages/api-client/src/pricing/index.ts";
test("pricing formats explicit independent currencies and missing amounts", () => {
  assert.equal(displayMoney("19.99", "USD"), "USD $19.99");
  assert.match(displayMoney("24.79", "CAD"), /^CAD /);
  assert.equal(displayMoney(null, "CAD"), "CAD price unavailable");
  assert.equal(displayMoney("0.00", "USD"), "USD $0.00");
  assert.match(displayMoney("1234.56", "CAD", "fr-CA"), /1\s234,56/);
});
test("shared pricing SDK preserves monetary strings and sends version preconditions", async () => {
  const calls: { path: string; body: unknown }[] = [];
  const client = pricingClient(
    async <T,>(path: string, options?: RequestInit) => {
      calls.push({
        path,
        body: options?.body ? JSON.parse(String(options.body)) : null,
      });
      return { data: {} } as T;
    },
  );
  await client.create(42, {
    currency: "CAD",
    proposed_amount: "24.79",
    reason: "Updated Canadian price",
    version: 7,
    change_source: "mobile",
  });
  assert.deepEqual(calls[0], {
    path: "seller/skus/42/price-revisions",
    body: {
      currency: "CAD",
      proposed_amount: "24.79",
      reason: "Updated Canadian price",
      version: 7,
      change_source: "mobile",
    },
  });
  await client.display(42, "CAD", "US");
  assert.equal(calls[1].path, "public/skus/42/price?currency=CAD&market=US");
});
