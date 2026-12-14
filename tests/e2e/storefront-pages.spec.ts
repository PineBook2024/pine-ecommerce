import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("storefront account, catalog, product and cart pages share the responsive Pine design", async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const pages = [
    ["/login", "Welcome back."],
    ["/register", "Make room for more stories."],
    ["/books", "Find your next chapter."],
    ["/books/notes-from-the-wild", "Notes from the Wild"],
    ["/cart", "Your book bag"],
  ];
  for (const size of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    for (const [path, title] of pages) {
      await page.goto(site + path);
      await expect(
        page.getByRole("heading", { level: 1, name: title, exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        path,
      ).toBeTruthy();
      await page.screenshot({
        path: `test-results/store-${path.split("/").filter(Boolean).join("-")}-${size.width}.png`,
        fullPage: true,
      });
    }
  }
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto(site + "/books/notes-from-the-wild");
  await expect(page.locator(".pine-product-main")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/store-product-dark-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("catalog filters submit GET requests and retain currency and territory in product links", async ({
  page,
}) => {
  await page.goto(site + "/books");
  await page
    .getByRole("searchbox", { name: "Title, author or ISBN", exact: true })
    .fill("The Quiet Atlas");
  await page.getByRole("button", { name: "Currency", exact: true }).click();
  await page.getByRole("checkbox", { name: "CAD", exact: true }).check();
  await expect(page).toHaveURL(/currency=CAD/);
  await page.getByRole("button", { name: "Territory", exact: true }).click();
  await page.getByRole("checkbox", { name: "Canada", exact: true }).check();
  await expect(page).toHaveURL(/territory=CA/);
  await expect(page).toHaveURL(/q=The\+Quiet\+Atlas/);
  await expect(
    page
      .locator(".pine-catalog-results")
      .getByRole("heading", { name: "The Quiet Atlas", exact: true }),
  ).toBeVisible();
  const link = page.locator(".pine-catalog-results .pine-book-title").first();
  await expect(link).toHaveAttribute("href", /currency=CAD/);
  await link.click();
  await expect(page).toHaveURL(/territory=CA/);
  await expect(
    page.getByRole("region", { name: "Display price" }),
  ).toContainText("CAD");
});

test("modern cart removes a real guest line and refreshes the header item count", async ({
  page,
}) => {
  await page.goto(site + "/books/notes-from-the-wild");
  await page
    .getByRole("button", { name: "Add to book bag", exact: true })
    .click();
  await expect(page).toHaveURL(/\/books\/notes-from-the-wild$/);
  const drawer = page.getByRole("dialog", { name: "Your book bag" });
  await expect(drawer).toBeVisible();
  const addedToast = page
    .locator(".pine-toast")
    .filter({ hasText: "Book added to your cart." });
  await expect(addedToast).toBeVisible();
  await addedToast
    .getByRole("button", { name: "Dismiss notification" })
    .click();
  await expect(addedToast).toHaveCount(0);
  await expect(
    drawer.getByRole("heading", { name: "Notes from the Wild", exact: true }),
  ).toBeVisible();
  await drawer.getByRole("link", { name: "View cart" }).click();
  await expect(page).toHaveURL(/\/cart\?/);
  await expect(
    page.getByRole("heading", { name: "Notes from the Wild", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".pine-bag-summary")).toContainText(
    "Estimated subtotal",
  );
  await page.screenshot({
    path: "test-results/store-filled-cart.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Remove Notes from the Wild", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your bag is empty.", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".pine-cart-count")).toHaveText("0");
  await expect(
    page
      .locator(".pine-toast")
      .filter({ hasText: "Notes from the Wild removed from your cart." }),
  ).toBeVisible();
});
