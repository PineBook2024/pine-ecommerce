import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("collapsible catalog filters apply on change without a search button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(site + "/books");
  const sidebar = page.getByRole("complementary", { name: "Book filters" });
  await expect(
    sidebar.getByRole("button", { name: "Search books" }),
  ).toHaveCount(0);
  await expect(sidebar.locator("button[aria-expanded=true]")).toHaveCount(0);
  await expect(sidebar.locator("select")).toHaveCount(0);
  await page.screenshot({ path: "test-results/catalog-collapsed-filters.png" });
  await sidebar
    .getByRole("button", { name: "Book Format", exact: true })
    .click();
  await sidebar
    .getByRole("checkbox", { name: "eBook (PDF)", exact: true })
    .check();
  await expect(page).toHaveURL(/format=pdf/);
  await expect(
    sidebar.getByRole("checkbox", { name: "eBook (PDF)", exact: true }),
  ).toBeChecked();
  await sidebar.getByRole("button", { name: "Subjects", exact: true }).click();
  await sidebar.getByRole("checkbox", { name: "Fiction", exact: true }).check();
  await expect(page).toHaveURL(/category=fiction/);
  await expect(page).toHaveURL(/format=pdf/);
  await sidebar
    .getByRole("checkbox", { name: "Fiction", exact: true })
    .uncheck();
  await expect(page).not.toHaveURL(/category=fiction/);
  await sidebar
    .getByRole("searchbox", { name: "Title, author or ISBN" })
    .fill("The Quiet Atlas");
  await expect(page).toHaveURL(/q=The\+Quiet\+Atlas/);
  await expect(
    page
      .locator(".pine-catalog-results")
      .getByRole("heading", { name: "The Quiet Atlas", exact: true }),
  ).toBeVisible();
  await sidebar.getByRole("link", { name: "Clear all" }).click();
  await expect(page).toHaveURL(site + "/books");
  await expect(
    sidebar.getByRole("searchbox", { name: "Title, author or ISBN" }),
  ).toHaveValue("");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
