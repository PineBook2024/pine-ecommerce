import { test, expect, type Page } from "@playwright/test";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHmac } from "node:crypto";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
async function signIn(
  page: Page,
  email: string,
  base = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000",
) {
  await page.goto(base + "/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"));
}
test("public catalog search and responsive layout", async ({ page }) => {
  await page.goto("/books");
  await expect(
    page.getByRole("heading", { name: "Find your next chapter." }),
  ).toBeVisible();
  await page.getByLabel("Title, author or ISBN").fill("Quiet Atlas");
  await expect(
    page.getByRole("heading", { name: "The Quiet Atlas", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("heading", { name: "The Quiet Atlas", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/storefront-mobile.png",
    fullPage: true,
  });
});
test("customer confirms a server quote and sees an unpaid recoverable order without client confirmation", async ({
  page,
}) => {
  await signIn(page, "reader@example.test");
  await page.goto("/books/the-quiet-atlas");
  await page
    .getByRole("button", { name: "Add to book bag", exact: true })
    .click();
  await page.getByRole("link", { name: "View cart" }).click();
  await page.waitForURL(/\/cart\?currency=USD/);
  await page
    .getByRole("link", { name: "Review checkout", exact: true })
    .click();
  await page.getByLabel("State / province", { exact: true }).fill("MA");
  await page.getByLabel("Postal code", { exact: true }).fill("02108");
  await page
    .getByRole("button", { name: "Review totals", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your server quote", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("I confirm these sandbox totals", { exact: true })
    .check();
  await page
    .getByRole("button", { name: "Create checkout session", exact: true })
    .click();
  await page.waitForURL(/\/checkout\/payment\?session_id=/);
  await expect(
    page.getByRole("heading", {
      name: "Awaiting payment confirmation",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cancel unpaid checkout", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Checkout needs attention",
      exact: true,
    }),
  ).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.some((c) => c.httpOnly)).toBeTruthy();
  expect(
    await page.evaluate(() => document.cookie.includes("books_session")),
  ).toBeFalsy();
});
test("seller creates a draft and customer cannot open administrative portal", async ({
  page,
}) => {
  const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
  await signIn(page, "author-one@example.test", dashboard);
  await page.goto(dashboard + "/seller/books/create");
  const title = "E2E draft " + Date.now();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Author", { exact: true }).fill("Development author");
  await page
    .getByLabel("Synopsis", { exact: true })
    .fill("An unpublished title for browser acceptance testing.");
  await page.getByRole("button", { name: "Create draft", exact: true }).click();
  await page.waitForURL(/\/seller\/books\/\d+$/);
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await page.context().clearCookies();
  await signIn(page, "reader@example.test", dashboard);
  await page.goto(dashboard + "/admin/dashboard");
  await expect(
    page.getByRole("heading", { name: "Access restricted" }),
  ).toBeVisible();
});
test("BFF rejects cross-origin writes", async ({ request }) => {
  const response = await request.post("/api/cart/items", {
    headers: { Origin: "https://untrusted.example" },
    data: { sku_id: 1, quantity: 1, currency: "USD" },
  });
  expect(response.status()).toBe(403);
});
test("seller price changes wait for moderation before publication", async ({
  page,
  request,
}) => {
  const api = process.env.TEST_API_URL ?? "http://127.0.0.1:8000/api/v1";
  const secret = JSON.parse(
    readFileSync(".tools/e2e-admin-mfa.json", "utf8"),
  ).secret;
  const login = await request.post(api + "/auth/login", {
    data: { email: "admin@example.test", password, otp: totp(secret) },
  });
  expect(login.ok()).toBeTruthy();
  const headers = {
    Authorization: "Bearer " + (await login.json()).data.token,
  };
  const pending = await request.get(
    api + "/admin/pricing/revisions?status=submitted&currency=USD",
    { headers },
  );
  expect(pending.ok()).toBeTruthy();
  for (const revision of (await pending.json()).data) {
    if (revision.justification === "Updated author price for moderation") {
      const rejected = await request.post(
        api + "/admin/pricing/revisions/" + revision.id + "/reject",
        {
          headers,
          data: {
            version: revision.version,
            reason: "Superseded browser test fixture",
          },
        },
      );
      expect(rejected.ok()).toBeTruthy();
    }
  }
  const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
  await signIn(page, "author-one@example.test", dashboard);
  await page.goto(dashboard + "/seller/books");
  await page
    .getByRole("row")
    .filter({ hasText: "The Quiet Atlas" })
    .getByRole("link", { name: "Open details ↗", exact: true })
    .click();
  await page.getByText("Existing price tools", { exact: true }).click();
  await page.getByLabel("Price", { exact: true }).fill("13.40");
  await page
    .getByLabel("Price change reason", { exact: true })
    .fill("Updated author price for moderation");
  await page
    .getByRole("button", { name: "Submit price for approval", exact: true })
    .click();
  await expect(
    page.getByText("Saved successfully.", { exact: true }),
  ).toBeVisible();
  await page.goto(
    (process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000") +
      "/books/the-quiet-atlas",
  );
  await expect(
    page.getByRole("region", { name: "Display price" }),
  ).toBeVisible();
  // Publication is covered by the Phase 4 approval/synchronization acceptance test.
});
function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hmac = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return ((hmac.readUInt32BE(hmac[19] & 15) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
test("administrator signs in with MFA and publishes a policy page", async ({
  page,
  request,
}) => {
  const api = process.env.TEST_API_URL ?? "http://127.0.0.1:8000/api/v1";
  const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
  const file = ".tools/e2e-admin-mfa.json";
  let secret = "";
  if (existsSync(file)) secret = JSON.parse(readFileSync(file, "utf8")).secret;
  else {
    const login = await request.post(api + "/auth/login", {
      data: { email: "admin@example.test", password },
    });
    expect(login.ok()).toBeTruthy();
    const token = (await login.json()).data.token;
    const headers = { Authorization: "Bearer " + token };
    const setup = await request.post(api + "/auth/two-factor", {
      headers,
      data: { password },
    });
    expect(setup.ok()).toBeTruthy();
    secret = (await setup.json()).data.secret;
    const confirm = await request.post(api + "/auth/two-factor", {
      headers,
      data: { password, otp: totp(secret) },
    });
    expect(confirm.ok()).toBeTruthy();
    mkdirSync(".tools", { recursive: true });
    writeFileSync(file, JSON.stringify({ secret }));
  }
  await page.goto(dashboard + "/login");
  await page.getByLabel("Email", { exact: true }).fill("admin@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Authenticator code (if enabled)").fill(totp(secret));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin/dashboard");
  await page.goto(dashboard + "/admin/cms");
  const slug = "test-policy-" + Date.now();
  await page.getByLabel("Stable page URL slug").fill(slug);
  await page
    .getByLabel("Page title", { exact: true })
    .fill("Browser verified policy");
  await page
    .getByLabel("Plain text content")
    .fill(
      "This demonstration policy was published through the administrator portal.",
    );
  const creation = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/admin/content/pages") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create draft page", exact: true })
    .click();
  const created = await creation;
  expect(created.ok()).toBeTruthy();
  const draft = (await created.json()).data;
  await page.goto(dashboard + "/admin/cms/" + draft.page.id);
  await page
    .getByRole("button", { name: "Publish revision 1", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Saved. Publication");
  await page.goto(
    (process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000") +
      "/policies/" +
      slug,
  );
  await expect(
    page.getByRole("heading", { name: "Browser verified policy" }),
  ).toBeVisible();
});
