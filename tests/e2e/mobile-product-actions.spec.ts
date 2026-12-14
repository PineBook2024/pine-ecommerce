import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
const backend = "http://127.0.0.1:8000/api/v1";
test.use({ viewport: { width: 393, height: 852 } });

test("home plus adds the API SKU without opening detail and reports failures", async ({
  page,
  request,
}) => {
  const { data: books } = await (
    await request.get(backend + "/books?sort=newest")
  ).json();
  const book = books[0];
  let fail = false;
  let payload: Record<string, unknown> = {};
  await page.route("**/api/v1/cart/items", (route) => {
    payload = route.request().postDataJSON();
    return route.fulfill({
      status: fail ? 422 : 200,
      json: fail
        ? { error: { message: "Price is unavailable." } }
        : { data: { saved: true } },
    });
  });
  await page.goto(mobile + "/shop");
  const shelf = page.getByLabel("trending books slider", { exact: true });
  await shelf
    .getByRole("button", { name: `Add ${book.title} to cart`, exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Added to your cart.");
  expect(payload).toMatchObject({
    sku_id: book.editions[0].sku_id,
    quantity: 1,
    currency: "USD",
    market: "US",
  });
  await expect(page).toHaveURL(/\/shop$/);
  fail = true;
  await shelf
    .getByRole("button", { name: `Add ${book.title} to cart`, exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Price is unavailable.");
  await expect(page.getByRole("button", { name: /wishlist/ })).toHaveCount(0);
});
