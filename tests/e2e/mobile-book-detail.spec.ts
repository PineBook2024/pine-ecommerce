import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
const backend = "http://127.0.0.1:8000/api/v1";
test.use({ viewport: { width: 393, height: 852 } });

test("real book detail renders artwork, editions and safe digital purchasing state", async ({
  page,
  request,
}) => {
  const response = await request.get(backend + "/books/notes-from-the-wild");
  expect(response.ok()).toBeTruthy();
  const { data: book } = await response.json();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile + "/shop/books/" + book.slug);
  await expect(
    page.getByRole("heading", { name: book.title, exact: true }),
  ).toBeVisible({ timeout: 60000 });
  await expect(
    page.getByRole("img", { name: book.title + " cover", exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("radio", { name: "eBook", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page.getByRole("button", { name: "Add to Cart", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByText("Digital checkout is currently unavailable in the app.", {
      exact: false,
    }),
  ).toBeAttached();
  await page
    .getByRole("button", { name: "Compare editions", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Compare Editions", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Choose eBook (PDF)", exact: true })
    .click();
  await page.getByRole("button", { name: "Enlarge book cover" }).click();
  await expect(page.getByRole("heading", { name: "Book Cover" })).toBeVisible();
  await page.getByRole("button", { name: "Close book details" }).click();
  await expect(
    page.getByRole("heading", { name: "Book Cover", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "See more about this book" }).click();
  await expect(
    page.getByRole("button", { name: "See less about this book" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/mobile-book-detail.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Save to wishlist", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
});

test("format selection sends the selected physical SKU to cart and handles failures", async ({
  page,
  request,
}) => {
  const { data: book } = await (
    await request.get(backend + "/books/notes-from-the-wild")
  ).json();
  const physical = {
    ...book.editions[0],
    sku_id: 9991,
    edition_id: 9991,
    edition_format: "paperback",
    fulfillment_method: "pod",
    amount: "18.99",
    pricing: undefined,
  };
  await page.route("**/api/v1/books/notes-from-the-wild?*", (route) =>
    route.fulfill({
      json: { data: { ...book, editions: [physical, ...book.editions] } },
    }),
  );
  let payload: Record<string, unknown> = {};
  let fail = false;
  await page.route("**/api/v1/cart/items", (route) => {
    payload = route.request().postDataJSON();
    return route.fulfill({
      status: fail ? 422 : 200,
      json: fail
        ? { error: { message: "This edition is no longer available." } }
        : { data: { saved: true } },
    });
  });
  await page.goto(mobile + "/shop/books/notes-from-the-wild");
  await expect(
    page.getByRole("radio", { name: "Paperback", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  const cart = page.getByRole("button", { name: "Add to Cart", exact: true });
  await cart.click();
  await expect(
    page.getByText("Added to your bag", { exact: true }),
  ).toBeVisible();
  expect(payload).toEqual({
    sku_id: 9991,
    quantity: 1,
    currency: "USD",
    market: "US",
  });
  await page.getByRole("button", { name: "Close cart", exact: true }).click();
  await page.getByRole("radio", { name: "eBook", exact: true }).click();
  await expect(cart).toBeEnabled();
  await cart.click();
  await expect(
    page.getByText("Added to your bag", { exact: true }),
  ).toBeVisible();
  expect(payload).toEqual({
    sku_id: book.editions[0].sku_id,
    quantity: 1,
    currency: "USD",
    market: "US",
  });
  await page.getByRole("button", { name: "Close cart", exact: true }).click();
  await page.getByRole("radio", { name: "Paperback", exact: true }).click();
  fail = true;
  await cart.click();
  await expect(page.getByRole("alert")).toContainText(
    "This edition is no longer available.",
  );
});
