import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3251";
const password = JSON.parse(
  readFileSync(".tools/e2e-credentials.json", "utf8"),
).password;
test("author dashboard and publishing pages share the themed responsive workspace", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(dashboard + "/login");
  await page
    .getByLabel("Email", { exact: true })
    .fill("author-one@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/seller/dashboard");
  await expect(page.locator(".seller-shell")).toBeVisible();
  await expect(page.locator(".admin-stat")).toHaveCount(7);
  await expect(page.locator(".seller-hero")).toHaveCSS(
    "background-image",
    /study-nook/,
  );
  await expect(
    page.getByRole("navigation", { name: "Author modules" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Seller applications", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/author-dashboard-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Collapse sidebar", exact: true })
    .click();
  await expect(page.locator(".admin-sidebar")).toHaveCSS("width", "76px");
  await page
    .getByRole("button", { name: "Expand sidebar", exact: true })
    .click();
  const sections = [
    "books",
    "editions",
    "files",
    "pricing",
    "orders",
    "pod-products",
    "earnings",
    "statements",
    "disputes",
    "payouts",
    "analytics",
    "settings",
  ];
  for (const section of sections) {
    await page.goto(dashboard + "/seller/" + section);
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".seller-shell")).toBeVisible();
    await expect(page.locator(".admin-main h1").first()).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Breadcrumb" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBeTruthy();
    await expect(
      page.getByText(
        "This section requires additional permissions or is temporarily unavailable.",
      ),
    ).toHaveCount(0);
    if (["books", "pricing", "settings", "analytics"].includes(section))
      await page.screenshot({
        path: `test-results/author-${section}-desktop.png`,
        fullPage: true,
      });
  }
  await page.goto(dashboard + "/seller/books");
  const detail = page.getByRole("link", { name: /Open details/ }).first();
  await expect(detail).toBeVisible();
  await detail.click();
  await expect(page.locator(".seller-shell")).toBeVisible();
  await expect(page.locator(".admin-main h1").first()).toBeVisible();
  await page.screenshot({
    path: "test-results/author-book-editor.png",
    fullPage: true,
  });
  await page.goto(dashboard + "/seller/books/create");
  await expect(page.locator(".seller-shell")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "A new story starts here." }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(dashboard + "/seller/dashboard");
  await expect(page.locator(".seller-hero")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    page.getByRole("navigation", { name: "Author modules" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Reports", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Seller sales reports" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/author-reports-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
