import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test.use({ viewport: { width: 393, height: 852 } });
test("checkout contact edit, persistent navigation and successful cart drawer", async ({
  page,
}) => {
  let name = "Test Reader";
  const item = {
    id: 1,
    sku_id: 101,
    title: "A New Chapter",
    slug: "a-new-chapter",
    edition_format: "paperback",
    fulfillment_method: "pod",
    seller: "Pine",
    seller_id: 1,
    quantity: 1,
    available: true,
    unit_price: "18.99",
    line_total: "18.99",
    price_version: 1,
    cover_url: null,
  };
  const book = {
    id: 1,
    slug: item.slug,
    title: item.title,
    authors: [{ name: "Pine Author" }],
    synopsis: "Find your next chapter.",
    cover_url: null,
    reviews: [],
    categories: [],
    editions: [
      {
        sku_id: 101,
        edition_id: 1,
        edition_format: "paperback",
        fulfillment_method: "pod",
        currency: "USD",
        amount: "18.99",
      },
    ],
  };
  let added = false;
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/api/v1/")[1];
    let data: unknown = [];
    if (path === "auth/login") data = { token: "ui-test-token" };
    if (path === "auth/me")
      data = {
        user: { name },
        roles: ["customer"],
        sellers: [],
        email_verified: true,
      };
    if (path === "account/profile") {
      if (route.request().method() === "PATCH")
        name = route.request().postDataJSON().name;
      data = {
        id: 1,
        name,
        email: "reader@example.test",
        email_verified_at: "2026-01-01",
      };
    }
    if (path === "cart/items") {
      added = true;
      data = item;
    }
    if (path === "cart")
      data = {
        id: 1,
        version: 1,
        currency: "USD",
        market: "US",
        status: "active",
        subtotal: "18.99",
        display_only: false,
        items: [item],
      };
    if (path === "books/" + item.slug) data = book;
    if (path === "books" || path === "search") data = [book];
    if (path === "notifications" || path === "library" || path === "orders")
      data = { data: [], total: 0, current_page: 1, last_page: 1 };
    if (path === "home")
      data = { collections: [], categories: [], banners: [], promotions: [] };
    await route.fulfill({
      json: {
        data,
        meta: { next_cursor: null, total: 0, current_page: 1, last_page: 1 },
      },
    });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill("TestPassword123!");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await page.getByRole("tab", { name: "Bag", exact: true }).click();
  await page
    .getByRole("button", { name: /checkout/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(
    page.getByRole("tablist", { name: "Main navigation" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit contact information" }).click();
  await expect(page.getByLabel("Full name", { exact: true })).toHaveValue(
    "Test Reader",
  );
  await page.getByLabel("Full name", { exact: true }).fill("Updated Reader");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByText("Your contact information has been saved."),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/mobile-contact-themed.png",
    fullPage: true,
  });
  await page.getByRole("tab", { name: "Addresses", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Save address", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Support", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Send request", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Roles", exact: true }).click();
  await expect(
    page.getByText("Choose your space", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Contact", exact: true }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await page.getByRole("tab", { name: "Explore", exact: true }).click();
  await page
    .getByRole("button", { name: "View A New Chapter", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/books\/a-new-chapter$/);
  await expect(
    page.getByRole("tablist", { name: "Main navigation" }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Add to Cart", exact: true }).click();
  await expect(
    page.getByText("Added to your bag", { exact: true }),
  ).toBeVisible();
  expect(added).toBeTruthy();
  await expect(
    page.getByRole("button", { name: "View Cart", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Checkout", exact: true }),
  ).toBeInViewport({ ratio: 1 });
  await page.screenshot({
    path: "test-results/mobile-cart-drawer.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "View Cart", exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await page.getByRole("tab", { name: "Explore", exact: true }).click();
  await page
    .getByRole("button", { name: "View A New Chapter", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Add to Cart", exact: true }).click();
  await page.getByRole("button", { name: "Checkout", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(
    page.getByRole("tablist", { name: "Main navigation" }),
  ).toHaveCount(1);
});
