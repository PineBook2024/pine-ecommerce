import { test, expect, type Page } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test.use({ viewport: { width: 393, height: 852 } });
const quoteId = "7c6fd625-71bc-4230-8f91-b163e244eecc";
function cart(digital = false) {
  return {
    id: 10,
    currency: "USD",
    market: "US",
    version: 1,
    status: "active",
    subtotal: "18.99",
    items: [
      {
        id: 1,
        sku_id: 101,
        title: "Notes from the Wild",
        slug: "notes-from-the-wild",
        edition_format: digital ? "pdf" : "paperback",
        fulfillment_method: digital ? "digital" : "pod",
        seller: "Test Press",
        seller_id: 1,
        quantity: 1,
        available: true,
        unit_price: "18.99",
        line_total: "18.99",
        price_version: 1,
        cover_url: null,
      },
    ],
  };
}
function quote(digital = false) {
  return {
    quote_id: quoteId,
    cart_id: 10,
    cart_version: 1,
    currency: "USD",
    market: "US",
    channel: "native",
    subtotal: "18.99",
    discounts: "1.00",
    taxes: "1.00",
    shipping: "5.00",
    total: "23.99",
    coupon: "READ10",
    items: [],
    policy_requirements: digital ? ["native_digital_purchase_blocked"] : [],
    payment_channels_allowed: digital ? [] : ["stripe_sandbox_hosted"],
    provisional: true,
    mode: "sandbox",
    expires_at: new Date(Date.now() + 600000).toISOString(),
  };
}
async function setup(page: Page, digital = false) {
  await page.addInitScript(() => {
    (window as unknown as { payments: string[] }).payments = [];
    window.open = ((url: string) => {
      (window as unknown as { payments: string[] }).payments.push(String(url));
      return null;
    }) as typeof window.open;
  });
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({ json: { data: { token: "checkout-test-token" } } }),
  );
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      json: {
        data: {
          user: { name: "Test Reader" },
          roles: ["customer"],
          sellers: [],
          email_verified: true,
        },
      },
    }),
  );
  await page.route("**/api/v1/account/profile", (route) =>
    route.fulfill({
      json: {
        data: {
          name: "Test Reader",
          email: "reader@example.test",
          email_verified_at: "2026-10-01T00:00:00Z",
        },
      },
    }),
  );
  await page.route("**/api/v1/account/addresses", (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: 45,
            recipient: "Test Reader",
            line1: "1 Test Street",
            line2: "",
            city: "Los Angeles",
            region: "CA",
            postal_code: "90001",
            country: "US",
          },
        ],
      },
    }),
  );
  await page.route("**/api/v1/cart?*", (route) =>
    route.fulfill({ json: { data: cart(digital) } }),
  );
  await page.route("**/api/v1/books?*", (route) =>
    route.fulfill({ json: { data: [] } }),
  );
  await page.route("**/api/v1/checkout/quotes", (route) => {
    if (!digital)
      expect(route.request().postDataJSON().address).not.toHaveProperty("id");
    expect(route.request().postDataJSON()).toMatchObject({
      channel: "native",
      currency: "USD",
      market: "US",
      billing_location: { country: "US", region: "CA", postal_code: "90001" },
    });
    return route.fulfill({ json: { data: quote(digital) } });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile + "/login?next=checkout&coupon=READ10");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill("TestPassword123!");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/shop\/checkout\?coupon=READ10/);
}
async function addressAndReview(page: Page, digital = false) {
  await page
    .getByRole("button", { name: "Edit checkout address", exact: true })
    .click();
  for (const [label, value] of [
    ...(digital
      ? []
      : [
          ["Full name", "Test Reader"],
          ["Street address", "1 Test Street"],
          ["City", "Los Angeles"],
        ]),
    ["State / Province", "CA"],
    ["Postal code", "90001"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page
    .getByRole("button", { name: "Use this address", exact: true })
    .click();
  await page.getByRole("button", { name: "Review Order", exact: true }).click();
}

test("checkout forms quote native totals, retry idempotently and confirm only verified backend payment", async ({
  page,
}) => {
  let failStart = true;
  const keys: string[] = [];
  let verified = false;
  const session = () => ({
    id: "test-session",
    quote_id: quoteId,
    status: verified ? "completed" : "payment_pending",
    payment_status: verified ? "succeeded" : "pending",
    order_id: 81,
    order_number: "TEST-81",
    mode: "sandbox",
    expires_at: new Date(Date.now() + 600000).toISOString(),
  });
  await page.route("**/api/v1/checkout/sessions", (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    expect(route.request().postDataJSON()).toEqual({ quote_id: quoteId });
    return route.fulfill({
      status: failStart ? 503 : 200,
      json: failStart
        ? { error: { message: "Temporary session failure." } }
        : { data: session() },
    });
  });
  await page.route(
    "**/api/v1/checkout/sessions/test-session/payment",
    (route) =>
      route.fulfill({
        json: {
          data: {
            ...session(),
            hosted_url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
          },
        },
      }),
  );
  await page.route("**/api/v1/checkout/sessions/test-session/status", (route) =>
    route.fulfill({ json: { data: session() } }),
  );
  await setup(page);
  await expect(
    page.getByRole("radio", { name: "Card via Stripe Sandbox" }),
  ).toBeAttached();
  await expect(
    page.getByRole("button", { name: "Place Order", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Coupon code", { exact: true })).toHaveValue(
    "READ10",
  );
  await addressAndReview(page);
  await expect(page.getByText("USD $23.99", { exact: true })).toBeAttached();
  await page.screenshot({
    path: "test-results/mobile-checkout.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Place Order", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Temporary session failure.",
  );
  failStart = false;
  await page.getByRole("button", { name: "Place Order", exact: true }).click();
  await expect(page).toHaveURL(/session_id=test-session/);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { payments: string[] }).payments.length,
      ),
    )
    .toBe(1);
  expect(keys.length).toBe(2);
  expect(keys[0]).toBe(keys[1]);
  await expect(
    page.getByRole("heading", { name: "Payment Verified", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Your order is awaiting verified payment.", {
      exact: false,
    }),
  ).toBeVisible();
  verified = true;
  await page
    .getByRole("button", { name: "Check payment status", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Payment Verified", exact: true }),
  ).toBeVisible();
});

test("native digital checkout remains blocked after quoting", async ({
  page,
}) => {
  let starts = 0;
  await page.route("**/api/v1/checkout/sessions", (route) => {
    starts++;
    return route.fulfill({ status: 403, json: {} });
  });
  await setup(page, true);
  await addressAndReview(page, true);
  await expect(page.getByRole("alert")).toContainText(
    "Digital or mixed-cart payments are currently unavailable",
  );
  await expect(
    page.getByRole("button", { name: "Place Order", exact: true }),
  ).toBeDisabled();
  expect(starts).toBe(0);
});

test("payment provider configuration failures are shown and untrusted payment URLs never open", async ({
  page,
}) => {
  let configured = false;
  const session = {
    id: "test-session",
    quote_id: quoteId,
    status: "payment_pending",
    payment_status: "pending",
    order_id: 81,
    mode: "sandbox",
    expires_at: new Date(Date.now() + 600000).toISOString(),
  };
  await page.route("**/api/v1/checkout/sessions", (route) =>
    route.fulfill({ json: { data: session } }),
  );
  await page.route("**/api/v1/checkout/sessions/test-session/status", (route) =>
    route.fulfill({ json: { data: session } }),
  );
  await page.route(
    "**/api/v1/checkout/sessions/test-session/payment",
    (route) =>
      route.fulfill({
        status: configured ? 200 : 503,
        json: configured
          ? {
              data: {
                ...session,
                hosted_url: "https://checkout.stripe.com.attacker.invalid/pay",
              },
            }
          : {
              error: {
                message: "Stripe sandbox credentials are not configured.",
              },
            },
      }),
  );
  await setup(page);
  await addressAndReview(page);
  await page.getByRole("button", { name: "Place Order", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Stripe sandbox credentials are not configured.",
  );
  configured = true;
  await page
    .getByRole("button", { name: "Open Stripe Sandbox Payment", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("unexpected payment URL");
  expect(
    await page.evaluate(
      () => (window as unknown as { payments: string[] }).payments,
    ),
  ).toEqual([]);
  await expect(
    page.getByRole("heading", { name: "Payment Verified", exact: true }),
  ).toHaveCount(0);
});
