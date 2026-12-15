import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("new account overview is protected, responsive, and links to existing account screens", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.goto(site + "/account");
  await expect(page).toHaveURL(site + "/login");
  const password = JSON.parse(
    readFileSync(".tools/e2e-credentials.json", "utf8"),
  ).password;
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(site + "/", { timeout: 30000 });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(site + "/account");
  await expect(
    page.getByRole("heading", { level: 1, name: /Welcome back,/ }),
  ).toBeVisible();
  for (const section of [
    "orders",
    "library",
    "wishlist",
    "profile",
    "addresses",
    "notifications",
    "settings",
    "marketing-preferences",
    "support",
  ])
    await expect(
      page
        .locator("main")
        .locator('a[href="/account/' + section + '"]')
        .first(),
    ).toBeVisible();
  await page.screenshot({
    path: "test-results/account-overview-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/account-overview-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "Edit your profile", exact: false })
    .click();
  await expect(page).toHaveURL(site + "/account/profile");
  await expect(
    page.getByRole("heading", { name: "Profile", exact: true }),
  ).toBeVisible();
});
