import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
async function signIn(page: import("@playwright/test").Page) {
  await page.goto(site + "/login");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill(
      JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password,
    );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(site + "/", { timeout: 30000 });
}
test("Orders, Profile and Library retain protected real-account flows in the new UI", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto(site + "/account/profile");
  await expect(page).toHaveURL(site + "/login");
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(site + "/account/profile");
  await expect(
    page.getByRole("heading", { level: 1, name: "Profile", exact: true }),
  ).toBeVisible();
  const name = page.getByLabel("Full name", { exact: true });
  expect(await name.inputValue()).not.toBe("");
  const save = page.waitForResponse(
    (response) =>
      response.url().includes("/api/account/profile") &&
      response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  expect((await save).ok()).toBeTruthy();
  await expect(page.locator("main form").getByRole("status")).toContainText(
    "Saved successfully",
  );
  await expect(
    page.locator("main").getByLabel("Email address", { exact: true }),
  ).toHaveAttribute("readonly", "");
  await page.screenshot({
    path: "test-results/account-profile-desktop.png",
    fullPage: true,
  });
  const orders = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/orders",
  );
  await page.goto(site + "/account/orders");
  expect((await orders).ok()).toBeTruthy();
  await expect(
    page.getByRole("heading", { level: 1, name: "Your orders", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search orders on this page").fill("no-match-ui-check");
  await expect(
    page.getByRole("heading", { name: "No matching orders", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search orders on this page").fill("");
  const filtered = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/orders" &&
      new URL(response.url()).searchParams.get("status") === "confirmed",
  );
  await page
    .getByLabel("Status filter", { exact: true })
    .selectOption("confirmed");
  expect((await filtered).ok()).toBeTruthy();
  await page.getByLabel("Status filter", { exact: true }).selectOption("");
  await expect(
    page.getByRole("button", { name: "Refresh orders", exact: true }),
  ).toBeEnabled();
  await page.screenshot({
    path: "test-results/account-orders-desktop.png",
    fullPage: true,
  });
  if (await page.getByRole("link", { name: "View order details" }).count()) {
    await page
      .getByRole("link", { name: "View order details" })
      .first()
      .click();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Order details",
        exact: true,
      }),
    ).toBeVisible();
  }
  const library = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/library",
  );
  await page.goto(site + "/account/library");
  expect((await library).ok()).toBeTruthy();
  await expect(
    page.getByText("Loading your library", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "My Digital Library",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByLabel("Find a book")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Refresh access" }),
  ).toBeVisible();
  const refresh = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/library",
  );
  await page.getByRole("button", { name: "Refresh access" }).click();
  expect((await refresh).ok()).toBeTruthy();
  await expect(
    page.getByText("Loading your library", { exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/account-library-desktop.png",
    fullPage: true,
  });
  for (const path of ["profile", "orders", "library"]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(site + "/account/" + path);
    await expect(page.locator("main h1").first()).toBeVisible();
    if (path === "library") {
      await expect(
        page.getByText("Loading your library", { exact: true }),
      ).toHaveCount(0);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: "test-results/account-" + path + "-mobile.png",
      fullPage: true,
    });
  }
});
