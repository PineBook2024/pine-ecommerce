import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3000";
test("Account settings, preferences, notifications, addresses and wishlist work on desktop and mobile", async ({
  page,
}) => {
  test.setTimeout(300000);
  async function respectRateLimit(
    response:
      | import("@playwright/test").APIResponse
      | import("@playwright/test").Response,
  ) {
    if (response.status() !== 429) return false;
    const seconds = Number(response.headers()["retry-after"] ?? 60);
    await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1000));
    return true;
  }
  async function apiRequest(path: string, method = "GET", data?: unknown) {
    const send = () =>
      page.request.fetch(site + "/api/" + path, {
        method,
        headers: { Origin: site },
        ...(data ? { data } : {}),
      });
    let response = await send();
    if (await respectRateLimit(response)) response = await send();
    return response;
  }
  await page.goto(site + "/account/settings");
  await expect(page).toHaveURL(site + "/login");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(
      JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password,
    );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(site + "/", { timeout: 30000 });
  const screens = [
    ["marketing-preferences", "Email preferences"],
    ["settings", "Account settings"],
    ["wishlist", "Your wishlist"],
    ["notifications", "Notifications"],
    ["addresses", "Your addresses"],
  ];
  for (const [path, title] of screens) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const preferencesLoad =
      path === "marketing-preferences"
        ? page.waitForResponse(
            (r) =>
              r.url().includes("/api/marketing/preferences") &&
              r.request().method() === "GET",
          )
        : null;
    await page.goto(site + "/account/" + path);
    if (preferencesLoad && (await respectRateLimit(await preferencesLoad))) {
      const retry = page.waitForResponse(
        (r) =>
          r.url().includes("/api/marketing/preferences") &&
          r.request().method() === "GET",
      );
      await page.reload();
      expect((await retry).ok()).toBeTruthy();
    }
    await expect(
      page.getByRole("heading", { level: 1, name: title, exact: true }),
    ).toBeVisible();
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
    await expect(
      page.locator(
        'main nav[aria-label="Account navigation"] a[aria-current="page"]',
      ),
    ).toHaveAttribute("href", "/account/" + path);
    if (path === "settings") {
      await expect(
        page.getByRole("button", { name: "Sign out", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("Sign-in email", { exact: true }),
      ).toBeVisible();
    }
    if (path === "marketing-preferences") {
      const save = page.getByRole("button", {
        name: "Save marketing preference",
      });
      await expect(save).toBeEnabled();
      const current = await page
        .getByRole("checkbox", { name: "Optional marketing offers" })
        .isChecked();
      const response = page.waitForResponse(
        (r) =>
          r.url().includes("/api/marketing/preferences") &&
          r.request().method() === "PUT",
      );
      await save.click();
      expect((await response).ok()).toBeTruthy();
      await expect(page.locator("main").getByRole("status")).toHaveText(
        "Your email preference has been saved.",
      );
      const persisted = await apiRequest("marketing/preferences");
      expect(persisted.ok()).toBeTruthy();
      expect((await persisted.json()).data.opted_in).toBe(current);
      await expect(
        page.getByRole("checkbox", { name: "Optional marketing offers" }),
      ).toBeChecked({ checked: current });
    }
    if (path === "addresses") {
      await expect(
        page.getByRole("combobox", { name: /^Country/ }),
      ).toHaveValue("US");
      await page.getByRole("combobox", { name: /^Country/ }).selectOption("CA");
      await expect(
        page.getByRole("combobox", { name: /^Country/ }),
      ).toHaveValue("CA");
      await expect(
        page.getByRole("button", { name: "Save address" }),
      ).toBeVisible();
    }
    await page.screenshot({
      path: `test-results/account-${path}-desktop.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `test-results/account-${path}-mobile.png`,
      fullPage: true,
    });
  }
  // Save a real catalog book temporarily, remove it through the UI, and restore prior state.
  const catalog = await apiRequest("books?limit=1");
  expect(catalog.ok()).toBeTruthy();
  const catalogData = await catalog.json();
  const book = (
    Array.isArray(catalogData.data) ? catalogData.data : catalogData.data.data
  )[0];
  const before = await (await apiRequest("wishlist")).json();
  const wasSaved = before.data.some(
    (item: { id: number }) => item.id === book.id,
  );
  try {
    if (!wasSaved)
      expect(
        (await apiRequest("wishlist/items", "POST", { book_id: book.id })).ok(),
      ).toBeTruthy();
    // Full navigation reinitializes the shared wishlist provider from server data.
    await page.goto(site + "/account/wishlist");
    const remove = page.locator("main").getByRole("button", {
      name: `Remove ${book.title} from wishlist`,
      exact: true,
    });
    await expect(remove).toBeVisible();
    await page.screenshot({
      path: "test-results/account-wishlist-populated.png",
      fullPage: true,
    });
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/wishlist/items/${book.id}`) &&
        r.request().method() === "DELETE",
    );
    await remove.click();
    expect((await response).ok()).toBeTruthy();
    await expect(remove).toHaveCount(0);
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "removed from your wishlist" }),
    ).toBeVisible();
  } finally {
    const restore = wasSaved
      ? await apiRequest("wishlist/items", "POST", { book_id: book.id })
      : await apiRequest(`wishlist/items/${book.id}`, "DELETE");
    expect(restore.ok()).toBeTruthy();
  }
});
