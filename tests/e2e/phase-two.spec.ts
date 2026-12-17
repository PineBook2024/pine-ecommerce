import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
const storefront = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000";
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
async function login(page: Page, email: string, base: string) {
  await page.goto(base + "/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const responsePromise = page.waitForResponse((r) =>
    r.url().endsWith("/api/auth/login"),
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const response = await responsePromise;
  expect(response.status(), await response.text()).toBe(200);
  expect((await response.json()).data.token).toBeUndefined();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
}

test("WEB-01 anonymous seller and admin entries require sign in", async ({
  page,
}) => {
  for (const portal of ["seller", "admin"]) {
    await page.goto(dashboard + "/" + portal + "/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("browser session is HttpOnly, customer cannot enter admin, logout revokes session", async ({
  page,
}) => {
  await login(page, "reader@example.test", dashboard);
  await page.goto(dashboard + "/admin/dashboard");
  await expect(
    page.getByRole("heading", { name: "Access restricted" }),
  ).toBeVisible();
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.httpOnly && c.name !== "books_session");
  expect(session).toBeDefined();
  expect(
    await page.evaluate(
      (name) => document.cookie.includes(name + "="),
      session!.name,
    ),
  ).toBe(false);
  const me = await page.request.get(dashboard + "/api/auth/me");
  expect(me.status()).toBe(200);
  expect((await me.json()).data.roles).toContain("customer");
  const logout = await page.request.post(dashboard + "/api/auth/logout", {
    headers: { Origin: dashboard },
  });
  expect(logout.status(), await logout.text()).toBe(200);
  expect((await page.request.get(dashboard + "/api/auth/me")).status()).toBe(
    401,
  );
});

test("ROLE-03 approved seller selects own organization and retains customer browsing", async ({
  page,
}) => {
  await login(page, "author-one@example.test", dashboard);
  await page.goto(dashboard + "/seller/dashboard");
  await page.locator(".seller-context-picker > summary").click();
  await expect(
    page.getByRole("heading", { name: "Seller organization" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Author One", exact: true }).click();
  await expect(
    page
      .getByRole("main")
      .getByRole("status")
      .filter({ hasText: "Selected Author One" }),
  ).toContainText("Selected Author One");
  const forbidden = await page.request.post(
    dashboard + "/api/seller/context/select",
    { headers: { Origin: dashboard }, data: { seller_id: 999999 } },
  );
  expect(forbidden.status()).toBe(404);
  await page.goto(storefront + "/account/profile");
  await expect(page).not.toHaveURL(/\/login$/);
});

test("CSRF boundary rejects foreign browser origin", async ({ request }) => {
  const response = await request.post(dashboard + "/api/auth/logout", {
    headers: { Origin: "https://evil.example" },
  });
  expect(response.status()).toBe(403);
});

test("unverified registration has a recovery page and cannot apply for seller access", async ({
  page,
}) => {
  test.setTimeout(120000);
  const response = await page.request.post(dashboard + "/api/auth/register", {
    headers: { Origin: dashboard },
    data: {
      name: "Phase Two Reader",
      email: "phase-two-" + Date.now() + "@example.test",
      password,
      password_confirmation: password,
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  expect((await response.json()).data.token).toBeUndefined();
  const me = await page.request.get(dashboard + "/api/auth/me");
  expect((await me.json()).data.email_verified).toBe(false);
  await page.goto(dashboard + "/seller/dashboard");
  await expect(page).toHaveURL(/\/email-unverified$/);
  await expect(
    page.getByRole("heading", { name: "Verify your email" }),
  ).toBeVisible();
  const apply = () =>
    page.request.post(dashboard + "/api/seller/applications", {
      headers: { Origin: dashboard },
      data: {
        proposed_name: "Unverified Press",
        entity_type: "publisher",
        country: "US",
        agreement_version: "development-v1",
      },
    });
  let application = await apply();
  if (application.status() === 429) {
    const retryAfter = Number(application.headers()["retry-after"] ?? 60);
    await page.waitForTimeout((retryAfter + 1) * 1000);
    application = await apply();
  }
  expect(application.status()).toBe(403);
});
