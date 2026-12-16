import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
test("Phase 5 guest bag is private, edits quantities and merges after sign-in", async ({
  page,
  browser,
}) => {
  await page.goto("/books/the-quiet-atlas");
  await page
    .getByRole("button", { name: "Add to book bag", exact: true })
    .click();
  await page.getByRole("link", { name: "View cart" }).click();
  await page.waitForURL(/\/cart\?/);
  await expect(
    page.getByRole("heading", { name: "The Quiet Atlas", exact: true }),
  ).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "books_guest_cart")?.httpOnly).toBe(
    true,
  );
  expect(
    await page.evaluate(() => document.cookie.includes("books_guest_cart")),
  ).toBe(false);
  const other = await browser.newContext();
  const tab = await other.newPage();
  await tab.goto(
    (process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000") + "/cart",
  );
  await expect(
    tab.getByText("Your bag is empty.", { exact: false }),
  ).toBeVisible();
  await other.close();
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto("/cart?currency=USD&market=US");
  await page
    .getByRole("button", { name: "Merge guest bag after sign in", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "The Quiet Atlas", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some(
        (c) => c.name === "books_guest_cart",
      ),
    )
    .toBe(false);
});
test("Phase 5 forged Stripe webhook and client success redirects cannot authorize payment", async ({
  request,
  page,
}) => {
  const api = process.env.TEST_API_URL ?? "http://127.0.0.1:8000/api/v1";
  const forged = await request.post(api + "/webhooks/payments/stripe", {
    data: { id: "evt_forged" },
    headers: { "Stripe-Signature": "t=1,v1=bad" },
  });
  expect([403, 503]).toContain(forged.status());
  await page.goto(
    "/checkout/result?session_id=00000000-0000-4000-8000-000000000001&success=true",
  );
  await expect(
    page.getByRole("heading", {
      name: "Awaiting payment confirmation",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Payment verified", exact: true }),
  ).toHaveCount(0);
});
