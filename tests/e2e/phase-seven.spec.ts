import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
function otp(secret: string) {
  let bits = "";
  for (const c of secret)
    bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
      .indexOf(c)
      .toString(2)
      .padStart(5, "0");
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
test("Phase 7 seller earnings, currency filters and private statement download use authenticated API", async ({
  page,
}) => {
  await page.goto(dashboard + "/login");
  await page
    .getByLabel("Email", { exact: true })
    .fill("author-one@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(dashboard + "/seller/earnings");
  await expect(
    page.getByRole("heading", { name: "Seller earnings", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Available", exact: true }),
  ).toBeVisible();
  await page.getByLabel(/^Currency/).selectOption("CAD");
  await expect(page.getByText(/CAD.*0\.00/).first()).toBeVisible();
  await page.screenshot({
    path: "test-results/phase-seven-seller-earnings.png",
    fullPage: true,
  });
  await page.goto(dashboard + "/seller/statements");
  await page
    .getByRole("button", {
      name: "Generate statement for selected period",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("Private statement generated from the ledger checkpoint.", {
      exact: true,
    }),
  ).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page
    .getByRole("button", { name: /Download statement/ })
    .first()
    .click();
  const download = await downloadEvent;
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toMatch(/seller-statement-\d+\.csv/);
  await page.goto(dashboard + "/seller/payouts");
  await expect(
    page.getByRole("heading", { name: "Payout eligibility", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Payout blocked", { exact: true })).toBeVisible();
  const denied = await page.request.get(
    dashboard + "/api/admin/finance/overview",
  );
  expect(denied.status()).toBe(403);
});
test("Phase 7 staff finance gates and maker cannot approve their own policy", async ({
  page,
}) => {
  const secret =
    process.env.TEST_ADMIN_MFA_SECRET ??
    JSON.parse(readFileSync(".tools/e2e-admin-mfa.json", "utf8")).secret;
  await page.goto(dashboard + "/login");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Authenticator code (if enabled)").fill(otp(secret));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin/dashboard");
  await page.goto(dashboard + "/admin/finance");
  await expect(
    page.getByRole("heading", {
      name: "Financial control center",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Live Enabled", { exact: true }).locator(".."),
  ).toContainText("Disabled");
  for (const [name, value] of [
    ["Digital hold days", "7"],
    ["Physical hold days", "14"],
    ["Reserve basis points (100 = 1%)", "1000"],
    ["Reserve duration days", "30"],
    ["Minimum payout in cents", "5000"],
    ["Daily payout limit in cents", "100000"],
    ["Daily payout count limit", "10"],
  ])
    await page.getByLabel(name, { exact: true }).fill(value);
  await page
    .getByRole("button", { name: "Draft financial policy", exact: true })
    .click();
  await expect(page.getByText(/Recorded\. Separate approval/)).toBeVisible();
  await page
    .getByRole("button", { name: /^Manage finance / })
    .first()
    .click();
  await page
    .getByRole("button", { name: /Approve policy \d+/ })
    .first()
    .click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "different finance approver",
  );
  for (const route of [
    "commissions",
    "ledger",
    "payout-batches",
    "adjustments",
    "disputes",
    "reconciliations",
    "finance-exceptions",
  ]) {
    await page.goto(dashboard + "/admin/" + route);
    await expect(
      page.getByRole("heading", {
        name: route.replaceAll("-", " "),
        exact: true,
      }),
    ).toBeVisible();
  }
  await page.screenshot({
    path: "test-results/phase-seven-admin-exceptions.png",
    fullPage: true,
  });
});
