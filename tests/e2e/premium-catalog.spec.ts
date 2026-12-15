import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("premium catalog matches the shared card design, preserves filters, and handles guest wishlist", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1190, height: 1322 });
  await page.goto(site + "/books");
  await expect(page.locator(".pine-reference-cover").first()).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Find your next chapter." }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/premium-books-desktop.png",
    fullPage: true,
  });
  await page.getByRole("radio", { name: "List view", exact: true }).check();
  await expect(page.locator(".pine-catalog-grid")).toHaveCSS(
    "grid-template-columns",
    /[\d.]+px$/,
  );
  await page.getByRole("radio", { name: "Grid view", exact: true }).check();
  const card = await page.locator(".pine-book-card").first().boundingBox();
  const heart = await page
    .locator(".pine-wishlist-heart")
    .first()
    .boundingBox();
  expect(heart!.y - card!.y).toBeLessThan(15);
  expect(card!.x + card!.width - heart!.x - heart!.width).toBeLessThan(15);
  await page.locator(".pine-wishlist-heart").first().click();
  await expect(
    page.locator(".pine-toast").filter({ hasText: "Sign in to save" }),
  ).toBeVisible();
  await expect(
    page.locator(".pine-book-card .pine-wishlist-message"),
  ).toHaveCount(0);
  const bounds = await page.locator(".pine-toast").first().boundingBox();
  expect(bounds!.y).toBeLessThan(40);
  expect(bounds!.x + bounds!.width).toBeGreaterThan(1100);
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + "/books");
  await page.screenshot({
    path: "test-results/premium-books-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.goto(site);
  await expect(
    page.locator("#new-this-week .pine-wishlist-heart").first(),
  ).toBeVisible();
  await expect(
    page.locator("#new-this-week .pine-reference-cover").first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("wishlist hearts save and remove real account favorites across listings and reloads", async ({
  page,
}) => {
  const password = JSON.parse(
    readFileSync(".tools/e2e-credentials.json", "utf8"),
  ).password;
  await page.goto(site + "/login");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(site + "/", { timeout: 20000 });
  await page.goto(site + "/books?q=Notes%20from%20the%20Wild");
  const heart = page.locator(".pine-wishlist-heart").first();
  if ((await heart.getAttribute("aria-pressed")) === "true") {
    await heart.click();
    await expect(heart).toHaveAttribute("aria-pressed", "false");
  }
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .locator(".pine-toast")
      .filter({ hasText: "Notes from the Wild saved to your wishlist." }),
  ).toBeVisible();
  await page.reload();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await page.goto(site + "/account/wishlist");
  await expect(page.locator("main")).toContainText("Notes from the Wild");
  await page.goto(site + "/books?q=Notes%20from%20the%20Wild");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
});
