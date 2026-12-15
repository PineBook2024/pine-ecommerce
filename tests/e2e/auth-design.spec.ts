import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;

test("Pine Book Publishing login and register use supplied assets and responsive, accessible controls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.goto(dashboard + "/login");
  await expect(
    page.getByRole("heading", { name: "Sign in to your account", exact: true }),
  ).toBeVisible();
  await expect(page.locator("body > header")).toBeHidden();
  await expect(page.locator(".auth-story-photo")).toBeVisible();
  await expect(page.locator(".auth-story .auth-brand img")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".auth-story-photo")
        .evaluate((element: HTMLImageElement) => element.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({
    path: "test-results/pine-book-login-desktop.png",
    fullPage: true,
  });
  await page
    .getByLabel("Password", { exact: true })
    .fill("VisibilityFixture8!");
  await page
    .getByRole("button", { name: "Show password", exact: true })
    .click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "text",
  );
  await page
    .getByRole("button", { name: "Hide password", exact: true })
    .click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "type",
    "password",
  );
  await page
    .getByRole("button", { name: "Sign in with SSO", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("SSO is not configured");
  await page
    .getByRole("button", { name: "Back to sign in", exact: true })
    .click();
  await page
    .getByRole("link", { name: "Forgot Password?", exact: true })
    .click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.goto(dashboard + "/register");
  await expect(
    page.getByRole("heading", { name: "Create your account", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/pine-book-register-desktop.png",
    fullPage: true,
  });
  for (const path of ["login", "register"]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(dashboard + "/" + path);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await expect(
      page.getByRole("button", {
        name: path === "login" ? "Sign in" : "Create account",
        exact: true,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: `test-results/pine-book-${path}-mobile.png`,
      fullPage: true,
    });
  }
  expect(errors).toEqual([]);
});

test("new registration form creates only an unverified customer account", async ({
  page,
}) => {
  await page.goto(dashboard + "/register");
  await page
    .getByLabel("Full name", { exact: true })
    .fill("Pine Book Publishing UI Reader");
  await page
    .getByLabel("Email", { exact: true })
    .fill(`pine-book-ui-${Date.now()}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/register") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  const response = await submitted;
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL(/\/email-unverified$/, { timeout: 20000 });
  const me = await page.request.get(dashboard + "/api/auth/me");
  const data = (await me.json()).data;
  expect(data.roles).toEqual(["customer"]);
  expect(data.email_verified).toBe(false);
});

test("remember me stores only the opted-in email and login remains a POST without JavaScript", async ({
  page,
  browser,
}) => {
  await page.goto(dashboard + "/login");
  await page
    .getByLabel("Email", { exact: true })
    .fill("author-one@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Remember me", { exact: true }).check();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/seller/dashboard");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("pine-book.remembered-email"),
    ),
  ).toBe("author-one@example.test");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    password,
  );
  await page.goto(dashboard + "/login");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(
    "author-one@example.test",
  );
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  const context = await browser.newContext({ javaScriptEnabled: false });
  const plain = await context.newPage();
  await plain.goto(dashboard + "/login");
  await plain
    .getByLabel("Email", { exact: true })
    .fill("noscript-ui@example.test");
  await plain
    .getByLabel("Password", { exact: true })
    .fill("NoScriptFixtureOnly8!");
  const sent = plain.waitForRequest(
    (request) => request.isNavigationRequest() && request.method() === "POST",
  );
  await plain.getByRole("button", { name: "Sign in", exact: true }).click();
  const submission = await sent;
  expect(new URL(submission.url()).search).toBe("");
  expect(submission.postData()).toContain("password=");
  await context.close();
});
