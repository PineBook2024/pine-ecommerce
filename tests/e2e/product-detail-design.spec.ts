import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("product detail gallery, edition panel, reviews and recommendations use the supplied design", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1680, height: 1050 });
  await page.goto(site + "/books/the-art-of-beginning-again");
  await expect(
    page.getByRole("heading", { level: 1, name: "The Art of Beginning Again" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Display price" }),
  ).toContainText("USD");
  const headerBounds = await page.locator(".pine-header-main").boundingBox();
  const contentBounds = await page
    .locator(".pine-detail-container")
    .first()
    .boundingBox();
  expect(Math.abs(headerBounds!.x - contentBounds!.x)).toBeLessThan(1);
  expect(Math.abs(headerBounds!.width - contentBounds!.width)).toBeLessThan(1);
  await page
    .getByRole("button", { name: "Next product image", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Angled cover", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Front cover", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Front cover", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByText("Price details & coupon preview", { exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Refresh price", exact: true }),
  ).toBeVisible();
  await page
    .getByText("Price details & coupon preview", { exact: true })
    .click();
  await expect(page.getByText("1 digital copy", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Digital editions are limited to one copy per purchase."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Increase quantity" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Reader Reviews", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Write a review", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Submit review", exact: true }),
  ).toBeVisible();
  const reviewDialog = page.getByRole("dialog", {
    name: "Write a review",
    exact: true,
  });
  await expect(reviewDialog).toBeVisible();
  await reviewDialog.getByRole("button", { name: "Close review form" }).click();
  await expect(reviewDialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "Write a review", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(reviewDialog).not.toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(
    page.getByRole("heading", { name: "You might also like", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".pine-global-footer")).toHaveCount(1);
  await page.screenshot({
    path: "test-results/product-detail-reference-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + "/books/notes-from-the-wild");
  await expect(
    page.locator(".pine-gallery-main .pine-reference-cover"),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/product-detail-reference-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("product Save for later synchronizes the real wishlist with homepage hearts", async ({
  page,
}) => {
  const { readFileSync } = await import("node:fs");
  const password = JSON.parse(
    readFileSync(".tools/e2e-credentials.json", "utf8"),
  ).password;
  await page.goto(site + "/login");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(site + "/", { timeout: 20000 });
  await page.goto(site + "/books/notes-from-the-wild");
  const save = page.locator(".pine-product-save");
  const original = await save.getAttribute("aria-pressed");
  await save.click();
  await expect(save).toHaveAttribute(
    "aria-pressed",
    original === "true" ? "false" : "true",
  );
  await expect(
    page.locator(".pine-toast").filter({
      hasText:
        original === "true"
          ? "Removed from your wishlist."
          : "Saved to your wishlist.",
    }),
  ).toBeVisible();
  await page.goto(site);
  await expect(
    page
      .locator("#new-this-week")
      .getByRole("button", { name: /Notes from the Wild.*wishlist/ })
      .first(),
  ).toHaveAttribute("aria-pressed", original === "true" ? "false" : "true");
  await page.goto(site + "/books/notes-from-the-wild");
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", original ?? "false");
});

test("coupon controls align and perform real preview and price refresh requests", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1680, height: 1050 });
  await page.goto(site + "/books/the-art-of-beginning-again");
  await page
    .getByText("Price details & coupon preview", { exact: true })
    .click();
  await page.getByLabel("Coupon preview code").fill("BOOKUITEST");
  const preview = page.waitForResponse(
    (response) =>
      response.url().includes("/api/pricing/preview") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Preview discount", exact: true })
    .click();
  expect((await preview).ok()).toBeTruthy();
  await expect(
    page.getByRole("region", { name: "Display price" }).getByRole("status"),
  ).toContainText(/preview|eligible/i);
  const refresh = page.waitForResponse((response) =>
    /\/api\/public\/skus\/\d+\/price/.test(response.url()),
  );
  await page
    .getByRole("button", { name: "Refresh price", exact: true })
    .click();
  expect((await refresh).ok()).toBeTruthy();
  await expect(
    page.getByRole("button", { name: "Refresh price", exact: true }),
  ).toBeEnabled();
  const input = await page.getByLabel("Coupon preview code").boundingBox();
  const button = await page
    .getByRole("button", { name: "Preview discount", exact: true })
    .boundingBox();
  expect(Math.abs(input!.height - button!.height)).toBeLessThan(1);
  await page.screenshot({
    path: "test-results/product-coupon-controls.png",
    fullPage: true,
  });
});
