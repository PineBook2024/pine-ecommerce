import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("forgot password matches account UI, submits POST, and handles success and errors", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(site + "/forgot-password");
  await expect(
    page.getByRole("heading", { name: "Forgot your password?", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".pine-auth-story img").first()).toBeVisible();
  await expect(page.locator("form.pine-reset-form")).toHaveAttribute(
    "method",
    "post",
  );
  await page.screenshot({
    path: "test-results/forgot-password-desktop.png",
    fullPage: true,
  });
  await page
    .getByLabel("Email address", { exact: true })
    .fill("unknown-reset-ui@example.test");
  const result = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/forgot-password") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Send reset link", exact: true })
    .click();
  expect((await result).ok()).toBeTruthy();
  await expect(page.getByRole("status")).toContainText("If an account matches");
  await expect(page).toHaveURL(site + "/forgot-password");
  await page.getByRole("button", { name: "Try another email" }).click();
  await page.route("**/api/auth/forgot-password", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        message: "The service is unavailable. Please try again.",
      }),
    }),
  );
  await page
    .getByLabel("Email address", { exact: true })
    .fill("unknown-reset-ui@example.test");
  await page
    .getByRole("button", { name: "Send reset link", exact: true })
    .click();
  await expect(
    page.locator(".pine-reset-form").getByRole("alert"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Send reset link", exact: true }),
  ).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + "/forgot-password");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/forgot-password-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: /Back to sign in/ })
    .first()
    .click();
  await expect(page).toHaveURL(site + "/login");
});
