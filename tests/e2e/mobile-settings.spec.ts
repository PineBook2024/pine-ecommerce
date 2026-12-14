import { test, expect, type Page } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8083";
test.use({ viewport: { width: 393, height: 852 } });

async function settings(page: Page) {
  let logoutFails = true;
  const securityRequests: Record<string, string>[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("auth/login"))
      return route.fulfill({
        json: { data: { token: "settings-test-token" } },
      });
    if (path.endsWith("auth/me"))
      return route.fulfill({
        json: {
          data: {
            user: { name: "Saad Reader" },
            roles: ["customer"],
            sellers: [],
            email_verified: true,
            mfa_confirmed: false,
          },
        },
      });
    if (path.endsWith("account/profile"))
      return route.fulfill({
        json: {
          data: { id: 8, name: "Saad Reader", email: "reader@example.test" },
        },
      });
    if (path.endsWith("/books"))
      return route.fulfill({ json: { data: [], meta: { next_cursor: null } } });
    if (path.endsWith("/home"))
      return route.fulfill({
        json: {
          data: {
            collections: [],
            categories: [],
            banners: [],
            promotions: [],
          },
        },
      });
    if (path.endsWith("/notifications"))
      return route.fulfill({
        json: {
          data: {
            data: [
              { id: "one", read_at: null, data: { title: "Account update" } },
            ],
            current_page: 1,
            last_page: 1,
          },
        },
      });
    if (path.endsWith("/orders"))
      return route.fulfill({
        json: { data: [], meta: { total: 0, current_page: 1, last_page: 1 } },
      });
    if (path.endsWith("/library"))
      return route.fulfill({
        json: { data: { data: [], total: 0, current_page: 1, last_page: 1 } },
      });
    if (path.endsWith("auth/two-factor")) {
      const body = route.request().postDataJSON();
      securityRequests.push(body);
      return route.fulfill({
        json: {
          data: body.otp
            ? { message: "Two-factor authentication enabled. Sign in again." }
            : { secret: "TESTSETUPKEY" },
        },
      });
    }
    if (path.endsWith("auth/logout"))
      return route.fulfill({
        status: logoutFails ? 503 : 200,
        json: logoutFails
          ? { errors: [{ message: "Unavailable" }] }
          : { data: { logged_out: true } },
      });
    return route.fulfill({ json: { data: [] } });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill("TestPassword123!");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await page.getByRole("tab", { name: "Profile", exact: true }).click();
  await page
    .getByRole("button", { name: "Settings", exact: true })
    .last()
    .click();
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();
  return {
    securityRequests,
    allowLogout: () => {
      logoutFails = false;
    },
  };
}

test("settings shows API identity, persists appearance and badges, and opens account actions", async ({
  page,
}) => {
  await settings(page);
  await expect(
    page.getByRole("heading", { name: "Saad Reader", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("reader@example.test", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Dark", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("pine_device_preferences_v1") ?? "{}")
            .appearance,
      ),
    )
    .toBe("dark");
  await page
    .getByRole("switch", { name: "Unread notification badges" })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("pine_device_preferences_v1") ?? "{}")
            .badges,
      ),
    )
    .toBe(false);
  await page.getByRole("tab", { name: "Light", exact: true }).click();
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await expect(
    page.getByText("English is currently the available app language."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close settings dialog" }).click();
  await page
    .getByRole("button", { name: "Download Settings", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Open My Library" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close settings dialog" }).click();
  await page.setViewportSize({ width: 393, height: 1550 });
  await page
    .getByRole("heading", { name: "Settings", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/mobile-settings.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page
    .getByRole("button", { name: "Personal Information", exact: true })
    .click();
  await expect(page).toHaveURL(/\/account\/profile$/);
});

test("settings enables two-factor authentication only after password and code confirmation", async ({
  page,
}) => {
  const state = await settings(page);
  await page
    .getByRole("button", { name: "Password & Security", exact: true })
    .click();
  await page
    .getByLabel("Current password", { exact: true })
    .fill("TestPassword123!");
  await page
    .getByRole("button", { name: "Set up authenticator", exact: true })
    .click();
  await expect(page.getByText("TESTSETUPKEY", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm authenticator", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Authenticator code", { exact: true }).fill("123456");
  await page
    .getByRole("button", { name: "Confirm authenticator", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  expect(state.securityRequests).toEqual([
    { password: "TestPassword123!" },
    { password: "TestPassword123!", otp: "123456" },
  ]);
});

test("settings confirms sign out and retains the session after a server failure", async ({
  page,
}) => {
  const state = await settings(page);
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirm sign out", exact: true })
    .click();
  await expect(
    page.getByText("Sign out failed. Please try again.", { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/account\/settings$/);
  state.allowLogout();
  await page
    .getByRole("button", { name: "Confirm sign out", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
});
