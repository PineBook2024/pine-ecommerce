import { test, expect } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import { createHmac } from "node:crypto";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
const storefront = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000";
function otp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret)
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  return ((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000)
    .toString()
    .padStart(6, "0");
}
test("Phase 4 author CAD revision requires admin approval and public refetch shows the same version", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(90000);
  const api = process.env.TEST_API_URL ?? "http://127.0.0.1:8000/api/v1";
  const secret = JSON.parse(
    readFileSync(".tools/e2e-admin-mfa.json", "utf8"),
  ).secret;
  const auth = await request.post(api + "/auth/login", {
    data: { email: "admin@example.test", password, otp: otp(secret) },
  });
  expect(auth.ok()).toBeTruthy();
  const headers = { Authorization: "Bearer " + (await auth.json()).data.token };
  const pending = await request.get(
    api + "/admin/pricing/revisions?status=submitted&currency=CAD",
    { headers },
  );
  expect(pending.ok()).toBeTruthy();
  for (const item of (await pending.json()).data) {
    if (item.justification === "Browser verified independent Canadian price") {
      const rejection = await request.post(
        api + "/admin/pricing/revisions/" + item.id + "/reject",
        {
          headers,
          data: {
            version: item.version,
            reason: "Superseded browser test fixture",
          },
        },
      );
      expect(rejection.ok()).toBeTruthy();
    }
  }
  await page.goto(dashboard + "/login");
  await page
    .getByLabel("Email", { exact: true })
    .fill("author-one@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
  await page.goto(dashboard + "/seller/pricing");
  await page
    .getByRole("textbox", { name: "Search book pricing", exact: true })
    .fill("The Quiet Atlas");
  const manage = page.getByRole("row").filter({ hasText: "The Quiet Atlas" });
  await manage.getByRole("button", { name: /Manage SKU/ }).click();
  await expect(
    page.getByRole("heading", { name: /SKU \d+: USD \/ CAD/ }),
  ).toBeVisible();
  const amount = "31." + String(Date.now() % 100).padStart(2, "0");
  await page
    .getByRole("combobox", { name: "Currency", exact: true })
    .selectOption("CAD");
  await page.getByLabel("Proposed price", { exact: true }).fill(amount);
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Browser verified independent Canadian price");
  const creation = page.waitForResponse(
    (r) =>
      r.url().endsWith("/price-revisions") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Save price draft", exact: true })
    .click();
  const response = await creation;
  expect(response.ok()).toBeTruthy();
  const revision = (await response.json()).data;
  await expect(
    page.getByRole("button", {
      name: "Submit price revision " + revision.id,
      exact: true,
    }),
  ).toBeVisible();
  const publicPage = await page.context().newPage();
  await publicPage.goto(
    storefront + "/books/the-quiet-atlas?territory=CA&currency=CAD",
  );
  const before = await publicPage
    .getByRole("region", { name: "Display price" })
    .innerText();
  await page
    .getByRole("button", {
      name: "Submit price revision " + revision.id,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Revision " + revision.id + ": submitted",
      exact: true,
    }),
  ).toBeVisible();
  const staffContext = await browser.newContext();
  const staff = await staffContext.newPage();
  await staff.goto(dashboard + "/login");
  await staff.getByLabel("Email", { exact: true }).fill("admin@example.test");
  await staff.getByLabel("Password", { exact: true }).fill(password);

  await staff.getByLabel("Authenticator code (if enabled)").fill(otp(secret));
  await staff.getByRole("button", { name: "Sign in", exact: true }).click();
  await staff.waitForURL((u) => !u.pathname.endsWith("/login"));
  await staff.goto(dashboard + "/admin/pricing");
  await staff
    .getByRole("combobox", { name: "Currency", exact: true })
    .selectOption("CAD");
  staff.once(
    "dialog",
    (d) => void d.accept("Reviewed browser Canadian pricing and scope"),
  );
  await staff
    .getByRole("button", {
      name: "Manage price revision " + revision.id,
      exact: true,
    })
    .click();
  await staff
    .getByRole("button", {
      name: "Approve revision " + revision.id,
      exact: true,
    })
    .click();
  await expect(
    staff.getByRole("button", {
      name: "Approve revision " + revision.id,
      exact: true,
    }),
  ).toHaveCount(0);
  if (await staff.getByRole("dialog").count())
    await staff
      .getByRole("button", { name: "Close record details", exact: true })
      .click();
  await publicPage
    .getByRole("button", { name: "Price details & coupon preview" })
    .click();
  await publicPage
    .getByRole("button", { name: "Refresh price", exact: true })
    .click();
  await expect(
    publicPage.getByRole("region", { name: "Display price" }),
  ).toContainText(
    "CAD " +
      new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "CAD",
      }).format(Number(amount)),
  );
  const canonical = await publicPage.request.get(
    storefront +
      "/api/public/skus/" +
      revision.sku_id +
      "/price?currency=CAD&market=CA",
  );
  expect(canonical.ok()).toBeTruthy();
  const price = (await canonical.json()).data;
  expect(price.effective_price).toBe(amount);
  expect(price.display_only).toBe(true);
  await expect(
    publicPage.getByRole("region", { name: "Display price" }),
  ).toContainText("version " + price.price_version);
  expect(before).not.toContain("CAD $" + amount);
  await staff.getByRole("button", { name: "policies", exact: true }).click();
  const policy = staff
    .locator("form")
    .filter({ has: staff.getByRole("heading", { name: /USD policy/ }) });
  await policy
    .getByLabel("Policy change reason", { exact: true })
    .fill("Verified existing USD guardrails through browser");
  const policyWrite = staff.waitForResponse(
    (r) =>
      r.request().method() === "PUT" && r.url().includes("/pricing/policies/"),
  );
  await policy
    .getByRole("button", { name: "Save policy", exact: true })
    .click();
  expect((await policyWrite).ok()).toBeTruthy();
  await staff.getByRole("button", { name: "audit", exact: true }).click();
  await expect(
    staff.getByRole("heading", { name: "policy.updated", exact: true }).first(),
  ).toBeVisible();
  await staffContext.close();
});
test("Phase 4 revalidation rejects unauthenticated callers", async ({
  request,
}) => {
  const response = await request.post(storefront + "/api/pricing/revalidate", {
    data: { version: 1 },
  });
  expect(response.status()).toBe(401);
});

test("Phase 4 authenticated revalidation accepts only valid events", async ({
  request,
}) => {
  const path = ".tools/pricing-revalidation-token.txt";
  const token =
    process.env.TEST_PRICING_REVALIDATION_TOKEN ??
    (existsSync(path) ? readFileSync(path, "utf8") : null);
  test.skip(
    !token,
    "Configured revalidation token is required for this integration check",
  );
  const headers = { Authorization: "Bearer " + token };
  const valid = await request.post(storefront + "/api/pricing/revalidate", {
    headers,
    data: { version: 1, book_id: 1 },
  });
  expect(valid.status()).toBe(200);
  const invalid = await request.post(storefront + "/api/pricing/revalidate", {
    headers,
    data: { version: "invalid" },
  });
  expect(invalid.status()).toBe(422);
});
