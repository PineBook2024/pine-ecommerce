import { test, expect, type Page } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test.use({ viewport: { width: 393, height: 852 } });

async function signIn(page: Page) {
  await page.route("**/api/v1/categories", (route) =>
    route.fulfill({
      json: { data: [{ id: 1, name: "Fiction", slug: "fiction" }] },
    }),
  );
  await page.route("**/api/v1/books?*", (route) =>
    route.fulfill({ json: { data: [], meta: { next_cursor: null } } }),
  );
  await page.route("**/api/v1/home?*", (route) =>
    route.fulfill({
      json: {
        data: { collections: [], categories: [], banners: [], promotions: [] },
      },
    }),
  );
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({ json: { data: { token: "profile-test-token" } } }),
  );
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({
      json: {
        data: {
          user: { name: "Saad Reader" },
          roles: ["customer"],
          sellers: [],
          email_verified: true,
        },
      },
    }),
  );
  await page.route("**/api/v1/account/profile", (route) =>
    route.fulfill({
      json: {
        data: { id: 77, name: "Saad Reader", email: "reader@example.test" },
      },
    }),
  );
  await page.route(/\/api\/v1\/orders(?:\?.*)?$/, (route) =>
    route.fulfill({
      json: { data: [], meta: { total: 4, current_page: 1, last_page: 1 } },
    }),
  );
  await page.route("**/api/v1/library?*", (route) =>
    route.fulfill({
      json: { data: { total: 3, data: [], last_page: 1, current_page: 1 } },
    }),
  );
  await page.route("**/api/v1/wishlist", (route) =>
    route.fulfill({ json: { data: [{ id: 1 }, { id: 2 }] } }),
  );
  await page.route(/\/api\/v1\/notifications(?:\?.*)?$/, (route) =>
    route.fulfill({
      json: {
        data: {
          data: [
            {
              read_at: null,
              data: { title: "Book update", message: "Your account update" },
            },
          ],
        },
      },
    }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill("TestPassword123!");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await page.getByRole("tab", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(
    page.getByRole("heading", { name: "Saad Reader", exact: true }),
  ).toBeVisible();
}

test("profile shows API identity and counts, account navigation and working dialogs", async ({
  page,
}) => {
  await signIn(page);
  await expect(
    page.getByRole("button", { name: "My Orders: 4", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Library Books: 3", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Wishlist Items: 2", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Profile", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Premium Reader", { exact: true })).toHaveCount(
    0,
  );
  await page.screenshot({
    path: "test-results/mobile-profile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Payment Methods", exact: true })
    .click();
  await expect(
    page.getByText("Saved payment methods are not available yet.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close profile dialog" }).click();
  await page
    .getByRole("button", { name: "Favorite Genres", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Explore Your Favorite Genres" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Explore Fiction", exact: true })
    .click();
  await expect(page).toHaveURL(/\/shop\/search\?.*category=fiction/);
  await page.goBack();
  await expect(page).toHaveURL(/\/account$/);
  for (const [label, path] of [
    ["Personal Information", "/account/profile"],
    ["My Orders", "/account/orders"],
    ["Downloaded Books", "/account/library"],
    ["Notifications", "/account/notifications"],
  ]) {
    await page.getByRole("button", { name: label, exact: true }).last().click();
    await expect(page).toHaveURL(new RegExp(path + "$"));
    await page.goBack();
    await expect(page).toHaveURL(/\/account$/);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

test("sign out requires confirmation and retains the session on server failure", async ({
  page,
}) => {
  let fail = true;
  await page.route("**/api/v1/auth/logout", (route) =>
    route.fulfill({
      status: fail ? 503 : 200,
      json: fail
        ? { error: { message: "Please retry sign out." } }
        : { data: { logged_out: true } },
    }),
  );
  await signIn(page);
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign Out?" })).toBeVisible();
  await page.getByRole("button", { name: "Stay Signed In" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Sign Out" }).click();
  await expect(page.getByRole("alert")).toContainText("Please retry sign out.");
  await expect(page).toHaveURL(/\/account$/);
  fail = false;
  await page.getByRole("button", { name: "Confirm Sign Out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("anonymous visitors cannot open the profile", async ({ page }) => {
  await page.goto(mobile + "/account");
  await expect(page).toHaveURL(/\/login$/);
});
