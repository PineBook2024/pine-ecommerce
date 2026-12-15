import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
const storefront = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000";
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
test("Phase 8 campaign publication, verified platform report export and monitoring remain staff gated", async ({
  page,
}) => {
  test.setTimeout(90000);
  if (process.env.CI)
    execFileSync("php", ["artisan", "cache:clear", "--no-interaction"], {
      cwd: "backend/api",
    });
  await page.goto(dashboard + "/login");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  const secret = JSON.parse(
    readFileSync(".tools/e2e-admin-mfa.json", "utf8"),
  ).secret;
  await page.getByLabel("Authenticator code (if enabled)").fill(otp(secret));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin/dashboard");
  await page.goto(dashboard + "/admin/marketing");
  await expect(
    page.getByRole("heading", { name: "Marketing campaigns", exact: true }),
  ).toBeVisible();
  const headline = "Browser offer " + Date.now();
  await page.getByLabel("Internal campaign name").fill(headline);
  await page.getByLabel("Public campaign headline").fill(headline);
  await page
    .getByLabel("Campaign text")
    .fill("A synthetic published content campaign.");
  await page.getByLabel("Internal destination path").fill("/books");
  await page.getByRole("combobox", { name: /^market/ }).selectOption("all");
  await page.getByRole("combobox", { name: /^channel/ }).selectOption("web");
  await page
    .getByLabel("Campaign start UTC")
    .fill(new Date(Date.now() - 3600000).toISOString());
  await page
    .getByLabel("Campaign end UTC")
    .fill(new Date(Date.now() + 86400000).toISOString());
  const responsePromise = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/admin/marketing/campaigns") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create marketing campaign", exact: true })
    .click();
  const response = await responsePromise;
  expect(response.ok()).toBeTruthy();
  const campaign = (await response.json()).data;
  await page
    .getByRole("button", {
      name: "Manage marketing " + campaign.id,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", {
      name: "publish campaign " + campaign.id,
      exact: true,
    })
    .click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "Saved.",
  );
  await page.goto(storefront + "/");
  await expect(
    page.getByRole("heading", { name: headline, exact: true }),
  ).toBeVisible();
  await page.goto(dashboard + "/admin/reports");
  await expect(
    page.getByRole("heading", { name: "Platform Sales Reports", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Report currency", { exact: true }).selectOption("CAD");
  await expect(page.locator(".sales-metric")).toHaveCount(7);
  await expect(page.locator(".sales-group")).toHaveCount(4);
  await expect(page.locator(".sales-metric").first()).toContainText("CAD");
  await expect(page.getByText("Loading your bookstore…")).toHaveCount(0);
  await page.setViewportSize({ width: 1448, height: 1086 });
  await expect(page.locator(".admin-sidebar")).toHaveCSS("width", "280px");
  await page
    .getByRole("button", { name: "Collapse sidebar", exact: true })
    .click();
  await expect(page.locator(".admin-sidebar")).toHaveCSS("width", "76px");
  await expect(page.locator(".admin-main")).toHaveCSS("overflow-y", "auto");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight <= innerHeight,
    ),
  ).toBeTruthy();
  await page.keyboard.press("Control+b");
  await expect(page.locator(".admin-sidebar")).toHaveCSS("width", "280px");
  await page.screenshot({
    path: "test-results/platform-sales-reports.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/platform-sales-reports-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1448, height: 1086 });
  const event = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export report CSV" }).click();
  expect(await (await event).failure()).toBeNull();
  await page.goto(dashboard + "/admin/monitoring");
  await expect(
    page.getByRole("heading", {
      name: "Operations and readiness",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      /blocked_pending_owner_security_provider_and_restore_signoff/,
    ),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/phase-eight-monitoring.png",
    fullPage: true,
  });
});
test("Phase 8 customer controls optional marketing consent and cannot read operational data", async ({
  page,
}) => {
  await page.goto(storefront + "/login");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(storefront + "/account/marketing-preferences");
  await expect(
    page.getByRole("heading", { name: "Email preferences" }),
  ).toBeVisible();
  const box = page.getByRole("checkbox", { name: "Optional marketing offers" });
  await expect(box).toBeEnabled();
  await box.check();
  await page.getByRole("button", { name: "Save marketing preference" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Your email preference has been saved.",
  );
  await box.uncheck();
  await page.getByRole("button", { name: "Save marketing preference" }).click();
  const denied = await page.request.get(
    storefront + "/api/admin/operations/overview",
  );
  expect(denied.status()).toBe(403);
  const health = await page.request.get(storefront + "/api/health/ready");
  expect(health.ok()).toBeTruthy();
  expect(Object.keys((await health.json()).data)).toEqual(["ready"]);
  expect(health.headers()["cache-control"]).toContain("no-store");
});

test("Phase 8 login forms keep credentials out of URLs when JavaScript is unavailable", async ({
  browser,
}) => {
  for (const base of [dashboard, storefront]) {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(base + "/login");
    await page
      .getByLabel("Email", { exact: true })
      .fill("no-script@example.test");
    await page
      .getByLabel("Password", { exact: true })
      .fill("NoScriptFixtureOnly8!");
    const submit = page.getByRole("button", { name: "Sign in", exact: true });
    await expect(page.locator("form").filter({ has: submit })).toHaveAttribute(
      "method",
      "post",
    );
    if (await submit.isEnabled()) {
      const sent = page.waitForRequest(
        (r) => r.isNavigationRequest() && r.method() === "POST",
      );
      await submit.click();
      const request = await sent;
      expect(new URL(request.url()).search).toBe("");
      expect(request.postData()).toContain("password=");
    }
    expect(page.url()).not.toContain("NoScriptFixture");
    await context.close();
  }
});
