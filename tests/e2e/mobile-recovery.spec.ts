import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test("Reference banner scales consistently and mobile password recovery preserves privacy", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [393, 598]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(mobile + "/login");
    await expect(
      page.getByRole("heading", { name: "Welcome Back", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Customer", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/mobile-banner-${width}.png`,
      fullPage: true,
    });
  }
  await page
    .getByRole("link", { name: "Forgot password?", exact: true })
    .click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(
    page.getByRole("heading", { name: "Forgot Password?", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Send reset link", exact: true })
    .click();
  await expect(
    page.getByText("Please enter a valid email address.", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 393, height: 852 });
  await page
    .getByLabel("Email address", { exact: true })
    .filter({ visible: true })
    .fill("nonexistent-mobile-recovery@example.test");
  await page.screenshot({
    path: "test-results/mobile-forgot-password.png",
    fullPage: true,
  });
  const reset = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/auth/forgot-password") &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Send reset link", exact: true })
    .click();
  expect((await reset).ok()).toBeTruthy();
  await expect(
    page.getByRole("heading", { name: "Check your inbox", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "For your privacy, we don’t confirm whether an email address is registered.",
      { exact: true },
    ),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Try another email address", exact: true })
    .click();
  await page.route("**/api/v1/auth/forgot-password", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        error: { message: "The service is unavailable. Please try again." },
      }),
    });
  });
  await page
    .getByRole("button", { name: "Send reset link", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "The service is unavailable.",
  );
  await page
    .getByRole("link", { name: "Back to Sign In", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
});
