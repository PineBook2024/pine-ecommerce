import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";

const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
function otp(secret: string) {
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
  return ((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
test("Pine Book Publishing admin overview preserves real modules, filters, security and mobile navigation", async ({
  page,
}) => {
  test.setTimeout(120000);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await page.setViewportSize({ width: 1536, height: 1024 });
  await page.goto(dashboard + "/login");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(
      process.env.TEST_PASSWORD ??
        JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8"))
          .password,
    );
  await page
    .getByLabel("Authenticator code (if enabled)")
    .fill(
      otp(JSON.parse(readFileSync(".tools/e2e-admin-mfa.json", "utf8")).secret),
    );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin/dashboard");
  await expect(
    page.getByRole("heading", { name: "Welcome back, Admin!" }),
  ).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".admin-stat-grid > a")).toHaveCount(7);
  await expect(page.locator(".admin-brand")).toContainText(
    "PINE BOOK PUBLISHING",
  );
  await expect(page.locator(".admin-brand img")).toHaveAttribute(
    "src",
    /pine-book-logo/,
  );
  await page
    .getByRole("button", { name: "Collapse sidebar", exact: true })
    .click();
  await expect(page.locator(".admin-brand .pine-logo-mark")).toBeVisible();
  await page
    .getByRole("button", { name: "Expand sidebar", exact: true })
    .click();
  await expect(
    page.getByRole("img", { name: /Sales and orders in USD/ }),
  ).toBeVisible();
  await expect(page.locator(".admin-overview")).not.toContainText(
    "Unable to load",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/pine-book-admin-desktop.png",
    fullPage: true,
  });
  await page.getByLabel("Chart interval").selectOption("weekly");
  await expect(page.getByLabel("Chart interval")).toHaveValue("weekly");
  await page.getByLabel("Search admin modules").fill("pricing");
  await expect(
    page
      .locator(".admin-search-results")
      .getByRole("link", { name: "Pricing", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search admin modules").press("Escape");
  await page.locator(".admin-date-picker > summary").click();
  await page
    .getByRole("combobox", { name: "Dashboard currency", exact: true })
    .selectOption("CAD", { timeout: 10000 });
  await page.getByRole("button", { name: "Apply date range" }).click();
  await expect(
    page.getByRole("img", { name: /Sales and orders in CAD/ }),
  ).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".admin-overview")).not.toContainText(
    "Unable to load",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    page.getByRole("navigation", { name: "Admin modules" }),
  ).toBeVisible();
  await page
    .locator(".admin-nav-backdrop")
    .click({ position: { x: 350, y: 300 } });
  await page.screenshot({
    path: "test-results/pine-book-admin-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1536, height: 1024 });
  await page
    .getByRole("link", { name: "Review Submissions", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Book moderation", exact: true }),
  ).toBeVisible();
  expect(failures).toEqual([]);
});
