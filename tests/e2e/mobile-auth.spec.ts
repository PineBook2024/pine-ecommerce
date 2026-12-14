import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const issuedTokens = new WeakMap<Page, string[]>();
test.afterEach(async ({ page, request }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
  for (const token of issuedTokens.get(page) ?? []) {
    await request.post("http://127.0.0.1:8000/api/v1/auth/logout", {
      headers: { Authorization: "Bearer " + token },
    });
  }
});
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
async function nativeApiBridge(page: Page) {
  const tokens: string[] = [];
  issuedTokens.set(page, tokens);
  // The native emulator uses 10.0.2.2; forward preview requests to the same local API.
  await page.route("**/api/v1/**", async (route) => {
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers":
        "content-type,authorization,x-seller-id,x-guest-cart",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: cors });
    const url = new URL(route.request().url());
    const response = await route.fetch({
      url: "http://127.0.0.1:8000" + url.pathname + url.search,
    });
    if (url.pathname.endsWith("/auth/login") && response.ok()) {
      const result = await response.json();
      if (result.data?.token) tokens.push(result.data.token);
    }
    try {
      await route.fulfill({
        response,
        headers: { ...response.headers(), ...cors },
      });
    } catch (error) {
      // Native navigators cancel off-screen requests while changing routes.
      if (
        !page.isClosed() &&
        !String(error).includes("Route is already handled")
      )
        throw error;
    }
  });
}
test("Native auth screens retain validation, tabs, password controls, registration contract and real customer login", async ({
  page,
}) => {
  test.setTimeout(150000);
  await nativeApiBridge(page);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(mobile + "/login");
  await expect(
    page.getByRole("heading", { name: "Welcome Back", exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1800);
  await page.screenshot({
    path: "test-results/mobile-sign-in.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(
    page.getByText("Please enter a valid email address.", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Password", { exact: true })
    .filter({ visible: true })
    .fill("VisibilityCheck123");
  await page
    .getByRole("button", { name: "Show password", exact: true })
    .click();
  await expect(
    page.getByLabel("Password", { exact: true }).filter({ visible: true }),
  ).toHaveAttribute("type", "text");
  await page
    .getByRole("button", { name: "Hide password", exact: true })
    .click();
  await expect(
    page.getByLabel("Password", { exact: true }).filter({ visible: true }),
  ).toHaveAttribute("type", "password");
  await page.getByRole("tab", { name: "Author / Seller", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "Author / Seller", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await expect(
    page.getByText("Google sign-in isn’t available yet.", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Continue with email", exact: true })
    .click();
  await page.getByRole("button", { name: "Use an authenticator code" }).click();
  await expect(
    page
      .getByLabel("Authenticator code", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Create Account", exact: false })
    .click();
  await expect(page).toHaveURL(/\/register\?intent=seller$/);
  await expect(
    page.getByRole("heading", { name: "Your Next Chapter", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Author / Seller", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page
    .getByLabel("Full name", { exact: true })
    .filter({ visible: true })
    .fill("UI Contract Check");
  await page
    .getByLabel("Email address", { exact: true })
    .filter({ visible: true })
    .fill("reader@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .filter({ visible: true })
    .fill("ValidationCheck123");
  await page
    .getByLabel("Confirm password", { exact: true })
    .filter({ visible: true })
    .fill("DifferentValue123");
  await page
    .getByRole("button", { name: "Create Account", exact: true })
    .click();
  await expect(
    page.getByText("Your passwords don’t match.", { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Confirm password", { exact: true })
    .filter({ visible: true })
    .fill("ValidationCheck123");
  await page
    .getByRole("checkbox", {
      name: "I agree to the Terms of Use and Privacy Policy",
    })
    .click();
  await page.route("**/api/v1/auth/register", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON();
    expect(body.channel).toBe("native");
    expect(body.role).toBeUndefined();
    expect(body.seller_id).toBeUndefined();
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        error: {
          message: "Please check your information.",
          fields: { email: ["This email address is already registered."] },
        },
      }),
    });
  });
  await page
    .getByRole("button", { name: "Create Account", exact: true })
    .click();
  await expect(
    page.getByText("This email address is already registered.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/mobile-register.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await page
    .getByRole("button", { name: "Create Account", exact: true })
    .scrollIntoViewIfNeeded();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.goto(mobile + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .filter({ visible: true })
    .fill("reader@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .filter({ visible: true })
    .fill(
      JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password,
    );
  await page
    .getByRole("checkbox", { name: "Keep me signed in", exact: true })
    .click();
  await expect(
    page.getByRole("checkbox", { name: "Keep me signed in", exact: true }),
  ).toHaveAttribute("aria-checked", "false");
  const login = page.waitForResponse(
    (r) =>
      r.url().includes("/api/v1/auth/login") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  expect((await login).ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/shop$/);
});

test("Seller tab sends a customer to onboarding without granting seller permissions", async ({
  page,
}) => {
  await nativeApiBridge(page);
  await page.goto(mobile + "/login?intent=seller");
  await page
    .getByLabel("Email address", { exact: true })
    .filter({ visible: true })
    .fill("reader@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .filter({ visible: true })
    .fill(
      JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password,
    );
  const identity = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/auth/me") && r.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  const response = await identity;
  expect(response.ok()).toBeTruthy();
  const me = await response.json();
  expect(me.data.sellers).toHaveLength(0);
  expect(me.data.roles).toContain("customer");
  await expect(page).toHaveURL(/\/seller\/application$/);
});

test("Local mobile web preview signs in directly against Laravel without a test bridge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(mobile + "/register");
  await expect(
    page.getByRole("heading", { name: "Your Next Chapter", exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(1600);
  await page.screenshot({
    path: "test-results/mobile-register-clean.png",
    fullPage: true,
  });
  await page.goto(mobile + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .filter({ visible: true })
    .fill("reader@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .filter({ visible: true })
    .fill(
      JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password,
    );
  const login = page.waitForResponse(
    (r) =>
      r.url().includes("/api/v1/auth/login") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  const response = await login;
  expect(response.ok()).toBeTruthy();
  const result = await response.json();
  issuedTokens.set(page, [result.data.token]);
  await expect(page).toHaveURL(/\/shop$/);
});
