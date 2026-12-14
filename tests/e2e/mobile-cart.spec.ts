import { test, expect, type Page } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test.use({ viewport: { width: 393, height: 852 } });
function fixture() {
  return {
    id: 91,
    currency: "USD",
    market: "US",
    status: "active",
    version: 1,
    subtotal: "31.49",
    display_only: true,
    items: [
      {
        id: 1,
        sku_id: 101,
        title: "Notes from the Wild",
        slug: "notes-from-the-wild",
        edition_format: "paperback",
        fulfillment_method: "pod",
        seller: "Test Press",
        seller_id: 1,
        quantity: 1,
        available: true,
        unit_price: "18.99",
        line_total: "18.99",
        price_version: 1,
        cover_url: null,
      },
      {
        id: 2,
        sku_id: 102,
        title: "The Art of Beginning Again",
        slug: "the-art-of-beginning-again",
        edition_format: "pdf",
        fulfillment_method: "digital",
        seller: "Test Press",
        seller_id: 1,
        quantity: 1,
        available: true,
        unit_price: "12.50",
        line_total: "12.50",
        price_version: 1,
        cover_url: null,
      },
    ],
  };
}
async function mockCatalog(page: Page) {
  await page.route("**/api/v1/books?*", (route) =>
    route.fulfill({ json: { data: [] } }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
}
test("cart quantity and removal use versioned APIs and preserve the digital quantity rule", async ({
  page,
}) => {
  let cart = fixture();
  await mockCatalog(page);
  await page.route("**/api/v1/cart?*", (route) =>
    route.fulfill({ json: { data: cart } }),
  );
  await page.route("**/api/v1/cart/items/*", (route) => {
    const input = route.request().postDataJSON();
    expect(input.version).toBe(cart.version);
    expect(input.currency).toBe("USD");
    expect(input.market).toBe("US");
    const id = Number(route.request().url().split("/").pop());
    cart = {
      ...cart,
      version: cart.version + 1,
      items:
        route.request().method() === "DELETE"
          ? cart.items.filter((item) => item.id !== id)
          : cart.items.map((item) =>
              item.id === id
                ? { ...item, quantity: input.quantity, line_total: "37.98" }
                : item,
            ),
      subtotal: route.request().method() === "DELETE" ? "12.50" : "50.48",
    };
    return route.fulfill({ json: { data: cart } });
  });
  await page.goto(mobile + "/shop/cart");
  await expect(page.getByRole("heading", { name: "My Cart" })).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Bag", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("button", {
      name: "Increase quantity for The Art of Beginning Again",
      exact: true,
    }),
  ).toBeDisabled();
  await page
    .getByRole("button", {
      name: "Increase quantity for Notes from the Wild",
      exact: true,
    })
    .click();
  await expect(
    page.getByLabel("Quantity for Notes from the Wild: 2", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Quantity updated.");
  await page.screenshot({
    path: "test-results/mobile-cart.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Remove Notes from the Wild", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "View Notes from the Wild", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Subtotal (1 item)", { exact: true }),
  ).toBeAttached();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("coupon uses a native server quote with a real address and carries the code to checkout", async ({
  page,
}) => {
  const cart = fixture();
  await mockCatalog(page);
  await page.route("**/api/v1/cart?*", (route) =>
    route.fulfill({ json: { data: cart } }),
  );
  await page.route("**/api/v1/checkout/quotes", (route) => {
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({
      channel: "native",
      currency: "USD",
      market: "US",
      coupon: "READ10",
      billing_location: { country: "US", region: "CA", postal_code: "90001" },
      address: {
        recipient: "Test Reader",
        city: "Los Angeles",
        line1: "1 Test Street",
      },
    });
    return route.fulfill({
      json: {
        data: {
          cart_version: 1,
          subtotal: "31.49",
          discounts: "3.15",
          shipping: "4.00",
          taxes: "2.00",
          total: "34.34",
          currency: "USD",
          coupon: "READ10",
          expires_at: new Date(Date.now() + 600000).toISOString(),
          policy_requirements: ["native_digital_purchase_blocked"],
          payment_channels_allowed: [],
        },
      },
    });
  });
  await page.goto(mobile + "/shop/cart");
  await page.getByLabel("Coupon code", { exact: true }).fill("READ10");
  await page.getByRole("button", { name: "Apply coupon", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Delivery & Tax Estimate" }),
  ).toBeVisible();
  for (const [label, value] of [
    ["recipient", "Test Reader"],
    ["line1", "1 Test Street"],
    ["city", "Los Angeles"],
    ["region", "CA"],
    ["postal_code", "90001"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page
    .getByRole("button", { name: "Calculate estimate", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Coupon checked.");
  await expect(page.getByText("USD $34.34", { exact: true })).toBeAttached();
  await page
    .getByRole("button", { name: "Secure Checkout", exact: true })
    .click();
  await expect(page).toHaveURL(/\/shop\/checkout\?coupon=READ10/);
  await expect(
    page.getByText("Sign in to complete your order", { exact: true }),
  ).toBeVisible();
});
test("empty and failed carts show recovery actions", async ({ page }) => {
  let fail = true;
  await page.route("**/api/v1/cart?*", (route) =>
    route.fulfill({
      status: fail ? 503 : 200,
      json: fail
        ? { error: { message: "Unavailable" } }
        : { data: { ...fixture(), items: [], subtotal: "0.00" } },
    }),
  );
  await page.goto(mobile + "/shop/cart");
  await expect(page.getByRole("alert")).toContainText(
    "Your cart couldn’t be loaded.",
  );
  fail = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(
    page.getByText("Your next chapter awaits.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Secure Checkout", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Explore Books", exact: true })
    .click();
  await expect(page).toHaveURL(/\/shop\/search$/);
});
