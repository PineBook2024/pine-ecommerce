import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
async function expireStaffWindow() {
  test.setTimeout(90000);
  // Real API middleware shares authenticated request counters across routes.
  // Keep its security limits intact before and after the exhaustive UI audit.
  await new Promise((resolve) => setTimeout(resolve, 32000));
  await new Promise((resolve) => setTimeout(resolve, 32000));
}
test.beforeAll(expireStaffWindow);
test.afterAll(expireStaffWindow);
async function navigate(page: Page, route: string, mobile = false) {
  if (mobile)
    await page
      .getByRole("button", { name: "Toggle navigation", exact: true })
      .click();
  const link = page
    .locator('.admin-sidebar a[href="/admin/' + route + '"]')
    .first();
  if (!(await link.isVisible()))
    await link
      .locator("xpath=ancestor::details[1]")
      .locator(":scope > summary")
      .click();
  await link.click();
  await expect(page).toHaveURL(new RegExp("/admin/" + route + "$"));
  await page.waitForLoadState("networkidle");
}
async function login(page: Page) {
  const password =
    process.env.TEST_PASSWORD ??
    JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
  const secret = JSON.parse(
    readFileSync(".tools/e2e-admin-mfa.json", "utf8"),
  ).secret;
  const bits = [...secret]
    .map((c) =>
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
        .indexOf(c)
        .toString(2)
        .padStart(5, "0"),
    )
    .join("");
  const bytes = [];
  for (let index = 0; index + 8 <= bits.length; index += 8)
    bytes.push(parseInt(bits.slice(index, index + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const otp = ((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
  await page.goto(dashboard + "/login");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Authenticator code (if enabled)").fill(otp);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin/dashboard");
  await expect(
    page.getByRole("heading", { name: "Welcome back, Admin!" }),
  ).toBeVisible({ timeout: 30000 });
}
test("admin workspaces retain every module with readable desktop and mobile layouts", async ({
  page,
}) => {
  test.setTimeout(300000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1600, height: 1050 });
  await login(page);
  expect(
    parseFloat(
      await page
        .locator(".admin-stat-value")
        .first()
        .evaluate((element) => getComputedStyle(element).fontSize),
    ),
  ).toBeGreaterThanOrEqual(25);
  await page.screenshot({
    path: "test-results/admin-readable-overview.png",
    fullPage: true,
  });
  const routes = [
    "sellers",
    "seller-applications",
    "catalog",
    "book-approvals",
    "pricing",
    "orders",
    "payments",
    "refunds",
    "checkout-exceptions",
    "commerce-settings",
    "finance",
    "commissions",
    "ledger",
    "payouts",
    "payout-batches",
    "balance-holds",
    "adjustments",
    "disputes",
    "finance-exceptions",
    "reconciliations",
    "pod-fulfillment",
    "fulfillment-exceptions",
    "shipments",
    "customers",
    "reviews",
    "support",
    "cms",
    "banners",
    "collections",
    "marketing",
    "reports",
    "monitoring",
    "request-events",
    "audit-logs",
    "promotions",
    "settings",
  ];
  for (const route of routes) {
    await navigate(page, route);
    await expect(
      page.locator(".admin-workspace h1").first(),
      route,
    ).toBeVisible({ timeout: 20000 });
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByRole("navigation", { name: "Breadcrumb" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      route,
    ).toBeTruthy();
  }
  await page.screenshot({
    path: "test-results/admin-settings-desktop.png",
    fullPage: true,
  });
  for (const route of [
    "customers",
    "cms",
    "finance",
    "orders",
    "pricing",
    "settings",
  ]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(dashboard + "/admin/" + route);
    await expect(page.locator(".admin-workspace h1").first()).toBeVisible({
      timeout: 20000,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      route + " mobile",
    ).toBeTruthy();
  }
  await page.screenshot({
    path: "test-results/admin-workspace-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("shadcn data tables search, sort, hide columns, paginate loaded rows and open record dialogs", async ({
  page,
}) => {
  test.setTimeout(120000);
  await login(page);
  await page.goto(dashboard + "/admin/customers");
  const table = page.getByRole("region", { name: "Records", exact: true });
  await expect(table.locator("tbody tr").first()).toBeVisible();
  const email = (
    await table.locator("tbody td").filter({ hasText: /@/ }).first().innerText()
  ).trim();
  await table
    .getByRole("textbox", { name: "Search records", exact: true })
    .fill(email);
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator("tbody")).toContainText(email);
  await table
    .getByRole("textbox", { name: "Search records", exact: true })
    .fill("does-not-exist-ui-fixture");
  await expect(
    table.getByText("No matching records", { exact: true }),
  ).toBeVisible();
  await table
    .getByRole("button", { name: "Clear search", exact: true })
    .click();
  const sort = table.getByRole("button", { name: "Id", exact: true });
  await sort.click();
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "descending");
  await sort.click();
  await expect(sort.locator("..")).toHaveAttribute("aria-sort", "ascending");
  await table.locator(".bh-column-menu > summary").click();
  await table.getByRole("checkbox", { name: "Name", exact: true }).uncheck();
  await expect(table.getByRole("columnheader", { name: /^Name/ })).toHaveCount(
    0,
  );
  await table.getByRole("checkbox", { name: "Name", exact: true }).check();
  await table.locator(".bh-column-menu > summary").click();
  const next = table.getByRole("button", {
    name: "Next page of records",
    exact: true,
  });
  if (await next.isEnabled()) {
    await next.click();
    await expect(
      table.getByRole("button", {
        name: "Previous page of records",
        exact: true,
      }),
    ).toBeEnabled();
  }
  await page.screenshot({
    path: "test-results/admin-shadcn-data-table.png",
    fullPage: true,
  });
  await page.goto(dashboard + "/admin/cms");
  await page
    .getByLabel("Stable page URL slug")
    .fill("record-dialog-" + Date.now());
  await page
    .getByLabel("Page title", { exact: true })
    .fill("Record dialog fixture");
  await page
    .getByLabel("Plain text content")
    .fill("A draft page for the record dialog test.");
  const creation = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/content/pages") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create draft page", exact: true })
    .click();
  expect((await creation).ok()).toBeTruthy();
  const manage = page.getByRole("button", { name: /^Manage cms / }).first();
  await expect(manage).toBeVisible({ timeout: 15000 });
  await manage.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("dialog").locator(".bh-record-details").first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Close record details", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
