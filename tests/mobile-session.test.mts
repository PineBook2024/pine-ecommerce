import { test } from "node:test";
import assert from "node:assert/strict";
import { createSessionLifecycle } from "../apps/mobile/src/services/session-lifecycle.ts";

test("MOBILE-01 revoked token purges protected state; stale 401 cannot log out another account", () => {
  const cache = new Map();
  const session = createSessionLifecycle(() => cache.clear());
  session.replace("account-a");
  cache.set("private", "account-a-data");
  assert.equal(session.revoke("account-a"), true);
  assert.equal(session.snapshot().token, null);
  assert.equal(cache.size, 0);
  session.replace("account-b");
  cache.set("private", "account-b-data");
  assert.equal(session.revoke("account-a"), false);
  assert.equal(session.snapshot().token, "account-b");
  assert.equal(cache.size, 1);
});

test("MOBILE-02 logout, account and seller switches purge cache and invalidate pending response revisions", () => {
  const cache = new Map();
  const session = createSessionLifecycle(() => cache.clear());
  session.replace("account-a");
  const before = session.snapshot();
  cache.set("private", "seller-a-data");
  session.select(42);
  assert.equal(cache.size, 0);
  assert.equal(session.snapshot().sellerId, 42);
  assert.notEqual(session.snapshot().revision, before.revision);
  cache.set("private", "seller-b-data");
  session.replace("account-b");
  assert.equal(cache.size, 0);
  assert.equal(session.snapshot().sellerId, null);
  session.replace(null);
  assert.equal(session.snapshot().token, null);
});
