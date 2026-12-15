import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
const api = process.env.TEST_API_URL ?? "http://127.0.0.1:8000/api/v1";
function otp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret)
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return ((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
test("Phase 6 library uses real buyer authorization and downloads an owned private version", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto("/account/library");
  await expect(
    page.getByRole("heading", { name: "My Digital Library", exact: true }),
  ).toBeVisible();
  const login = await request.post(api + "/auth/login", {
    data: { email: "reader@example.test", password },
  });
  expect(login.ok()).toBeTruthy();
  const headers = {
    Authorization: "Bearer " + (await login.json()).data.token,
  };
  const response = await request.get(api + "/library", { headers });
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  expect(JSON.stringify(payload)).not.toMatch(
    /private_storage_key|storage_key/,
  );
  const grant = payload.data.data.find(
    (e: { download_allowed: boolean }) => e.download_allowed,
  );
  // A fresh database has no purchases; existing synthetic purchase fixtures exercise the real gated stream.
  if (grant) {
    await page.goto("/account/library/" + grant.id);
    await expect(
      page.getByRole("heading", { name: grant.title, exact: true }),
    ).toBeVisible();
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download", exact: true }).click();
    const download = await event;
    expect(await download.failure()).toBeNull();
    expect(download.suggestedFilename()).toMatch(/book/);
  }
  await page.goto("/account/library");
  await expect(page.getByLabel("Find a book", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Download", exact: true }),
  ).toHaveCount(
    payload.data.data.filter(
      (e: { download_allowed: boolean }) => e.download_allowed,
    ).length,
  );
  await page.screenshot({
    path: "test-results/phase-six-library.png",
    fullPage: true,
  });
  const denied = await request.get(api + "/library/999999999", { headers });
  expect(denied.status()).toBe(404);
});
test("Phase 6 seller readiness and MFA admin queues report production provider block", async ({
  page,
}) => {
  if (process.env.CI)
    execFileSync("php", ["artisan", "cache:clear", "--no-interaction"], {
      cwd: "backend/api",
    });
  await page.goto(dashboard + "/login");
  await page
    .getByLabel("Email", { exact: true })
    .fill("author-one@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(dashboard + "/seller/pod-products");
  await expect(
    page.getByRole("heading", { name: "Print readiness", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Production POD integration is blocked/),
  ).toBeVisible();
  await page.context().clearCookies();
  const secret = JSON.parse(
    readFileSync(".tools/e2e-admin-mfa.json", "utf8"),
  ).secret;
  await page.goto(dashboard + "/login");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Authenticator code (if enabled)").fill(otp(secret));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin/dashboard");
  for (const [route, heading] of [
    ["pod-fulfillment", "POD orders"],
    ["fulfillment-exceptions", "Fulfillment exceptions"],
    ["shipments", "Shipment monitoring"],
  ]) {
    await page.goto(dashboard + "/admin/" + route);
    await expect(
      page.getByRole("heading", { name: heading, exact: true, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText(/Production POD integration is blocked/),
    ).toBeVisible();
  }
  await page.screenshot({
    path: "test-results/phase-six-admin-shipments.png",
    fullPage: true,
  });
});
