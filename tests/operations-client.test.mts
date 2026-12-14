import { test } from "node:test";
import assert from "node:assert/strict";
import { operationsClient } from "../packages/api-client/src/operations/index.ts";
test("operations transport preserves optimistic versions, publication boundaries and currency scope", async () => {
  const calls: { path: string; options?: RequestInit }[] = [];
  const client = operationsClient(
    async <T,>(path: string, options?: RequestInit) => {
      calls.push({ path, options });
      return { data: {} } as T;
    },
  );
  await client.publish(4, 3, "2026-10-17T00:00:00Z");
  assert.equal(calls[0].path, "admin/content/revisions/4/publish");
  assert.deepEqual(JSON.parse(calls[0].options!.body as string), {
    version: 3,
    starts_at: "2026-10-17T00:00:00Z",
  });
  await client.report("seller", "currency=CAD&from=2026-10-01&to=2026-10-16");
  assert.equal(
    calls[1].path,
    "seller/reporting/sales?currency=CAD&from=2026-10-01&to=2026-10-16",
  );
  await client.preference(false);
  assert.equal(calls[2].options?.method, "PUT");
  assert.deepEqual(JSON.parse(calls[2].options!.body as string), {
    opted_in: false,
  });
  assert.equal(
    client.reportPath("admin", "currency=USD"),
    "admin/reporting/sales/export?currency=USD",
  );
});
