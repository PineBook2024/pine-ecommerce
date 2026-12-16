import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("editorial homepage keeps reference sections, real catalog, search and recently viewed functional", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(site);
  await expect(
    page.getByRole("heading", { level: 1, name: "Good Books. Brighter Days." }),
  ).toBeVisible();
  for (const id of [
    "new-this-week",
    "bestsellers",
    "staff-picks",
    "kids-books",
    "recently-viewed",
    "trending-now",
  ])
    await expect(page.locator("#" + id)).toBeAttached();
  for (const id of [
    "brighter-living",
    "collections",
    "little-readers",
    "everyday-moments",
  ])
    await expect(page.locator("#" + id)).toBeAttached();
  await expect(
    page.locator("#new-this-week .pine-book-card").first(),
  ).toBeVisible();
  await expect(
    page.locator(".pine-home-hero .is-current video"),
  ).toHaveAttribute("src", "/brand/banner-video-1.mp4");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  for (const section of await page
    .locator(".pine-editorial-banner, .pine-shelf")
    .all()) {
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(850);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(700);
  await page.screenshot({
    path: "test-results/pine-home-desktop.png",
    fullPage: true,
  });
  const link = page.locator("#new-this-week .pine-book-title").first();
  const title = await link.innerText();
  await link.click();
  await expect(
    page.getByRole("heading", { level: 1, name: title, exact: true }),
  ).toBeVisible();
  await page.goto(site + "/#recently-viewed");
  await expect(
    page
      .locator("#recently-viewed")
      .getByRole("link", { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole("searchbox", { name: "Search books, authors and more" })
    .fill(title);
  await page
    .getByRole("button", { name: "Search the bookshop", exact: true })
    .click();
  await expect(page).toHaveURL(/\/books\?q=/);
  await expect(
    page.getByRole("heading", { name: "Find your next chapter." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await page.goto(site);
  const addition = page.waitForResponse(
    (r) =>
      r.url().includes("/api/cart/items") && r.request().method() === "POST",
  );
  await page.locator("#new-this-week .pine-add").first().click();
  const response = await addition;
  if (response.ok()) {
    await expect(page).toHaveURL(new RegExp("/$"));
    const drawer = page.getByRole("dialog", { name: "Your book bag" });
    await expect(drawer).toBeVisible();
    await expect(drawer.locator("article").first()).toBeVisible();
    await drawer.getByRole("link", { name: "View cart" }).click();
    await expect(page).toHaveURL(/\/cart\?/);
  } else {
    await expect(page.locator(".pine-toast-error").first()).toBeVisible();
    expect([401, 403, 409, 422, 503]).toContain(response.status());
  }
  expect(errors).toEqual([]);
});
test("mobile navigation and newsletter use real account consent without false subscription success", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site);
  await page.getByRole("button", { name: "Toggle shop navigation" }).click();
  await expect(
    page.getByRole("navigation", { name: "Shop categories" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Shop categories" })
    .getByRole("link", { name: "Kids", exact: true })
    .click();
  await expect(page).toHaveURL(/#kids-books/);
  await expect(
    page.getByRole("navigation", { name: "Shop categories" }),
  ).toBeHidden();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page
    .getByRole("textbox", { name: "Your email address", exact: true })
    .fill("homepage-reader@example.test");
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(
    "Sign in or create an account",
  );
  await page.screenshot({
    path: "test-results/pine-home-mobile.png",
    fullPage: true,
  });
});
test("homepage core content remains available without JavaScript and with reduced motion", async ({
  browser,
}) => {
  if (process.env.CI)
    execFileSync("php", ["artisan", "cache:clear", "--no-interaction"], {
      cwd: "backend/api",
    });
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  await page.goto(site);
  await expect(
    page.getByRole("link", { name: "Find Your Next Read", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".pine-slider-heading")).toContainText(
    "Brighter Days",
  );
  await expect(
    page.locator("#new-this-week .pine-book-title").first(),
  ).toBeVisible();
  await expect(page.locator(".pine-type-reserve")).toBeVisible();
  await context.close();
  const reduced = await browser.newContext({ reducedMotion: "reduce" });
  const motionPage = await reduced.newPage();
  await motionPage.goto(site);
  await expect(motionPage.locator(".pine-slider-heading")).toContainText(
    "Brighter Days",
  );
  expect(
    await motionPage.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  ).toBeTruthy();
  await reduced.close();
});
