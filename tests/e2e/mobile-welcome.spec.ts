import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test("Mobile welcome retains working navigation, slide controls and honest social sign-in states", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(mobile, { timeout: 120000 });
  await expect(
    page.getByRole("img", { name: "Pine Book Publishing logo", exact: true }),
  ).toBeVisible({ timeout: 90000 });
  await expect(
    page.getByRole("heading", {
      name: "Discover Stories for a Brighter Tomorrow",
      exact: true,
    }),
  ).toBeVisible();
  // Capture the settled design after the deliberately staggered entrance animation.
  await expect(page.getByRole("tab", { name: /^Welcome slide/ })).toHaveCount(
    4,
  );
  for (const label of ["Books", "Audiobooks", "eBooks", "Marketplace"]) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await page.waitForTimeout(2100);
  const social = await page
    .getByRole("button", { name: "Continue with Apple", exact: true })
    .boundingBox();
  const feature = await page
    .getByTestId("feature-icon-book")
    .locator("..")
    .boundingBox();
  const start = await page
    .getByRole("button", { name: "Get Started", exact: true })
    .boundingBox();
  const signIn = await page
    .getByRole("button", { name: "Sign In", exact: true })
    .boundingBox();
  expect(social!.y + social!.height).toBeLessThanOrEqual(832);
  expect(feature!.width).toBeCloseTo(social!.width, 0);
  expect(signIn!.y - start!.y - start!.height).toBeGreaterThanOrEqual(12);
  await page.screenshot({
    path: "test-results/mobile-welcome.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("tab", { name: "Welcome slide 4" }).click();
  await expect(
    page.getByRole("heading", { name: /^Independent Voices/ }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Welcome slide 2" }).click();
  await expect(
    page.getByRole("tab", { name: "Welcome slide 2" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByText("Stories That Bring Us Closer", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await expect(
    page.getByText("Google sign-in isn’t available yet.", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Continue with email", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(mobile);
  await page.getByRole("button", { name: "Get Started", exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(
    page.getByRole("heading", { name: "Your Next Chapter", exact: true }),
  ).toBeVisible();
  await page.goto(mobile);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: "Welcome Back", exact: true }),
  ).toBeVisible();
  await page.goto(mobile);
  await page.setViewportSize({ width: 360, height: 640 });
  await page
    .getByRole("button", { name: "Continue with Apple", exact: true })
    .scrollIntoViewIfNeeded();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/mobile-welcome-compact.png",
    fullPage: true,
  });
  await page
    .getByRole("button", {
      name: "Skip welcome and explore books",
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(/\/shop$/);
});

test("Welcome respects reduced motion and keeps alternate sign-in options dismissible", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto(mobile);
  await expect(
    page.getByRole("img", { name: "Pine Book Publishing logo", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Continue with Facebook", exact: true })
    .click();
  await expect(
    page.getByText("Facebook sign-in isn’t available yet.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close sign-in options" }).click();
  await expect(
    page.getByRole("button", { name: "Get Started", exact: true }),
  ).toBeVisible();
});

test("Welcome advances automatically", async ({ page }) => {
  await page.goto(mobile);
  await expect(
    page.getByRole("tab", { name: "Welcome slide 1" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("tab", { name: "Welcome slide 2" }),
  ).toHaveAttribute("aria-selected", "true", { timeout: 10000 });
});
