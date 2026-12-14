import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("Books mega menu supports hover, keyboard, outside close and real catalog navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(site + "/books");
  const menu = page.locator(".pine-books-menu");
  const trigger = menu.getByRole("button", { name: "Books", exact: true });
  await trigger.hover();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  for (const name of ["New & Trending", "Featured", "Fiction", "Non-Fiction"])
    await expect(
      menu.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  await page.screenshot({ path: "test-results/books-mega-desktop.png" });
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.mouse.click(1430, 900);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await menu
    .getByRole("link", { name: "Shop All Fiction", exact: true })
    .click();
  await expect(page).toHaveURL(/\/books\?category=fiction$/);
  await expect(
    page.getByRole("checkbox", { name: "Fiction", exact: true }),
  ).toBeChecked();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});
test("Books menu expands within mobile navigation without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + "/books");
  await page.getByRole("button", { name: "Toggle shop navigation" }).click();
  const menu = page.locator(".pine-books-menu");
  await menu.getByRole("button", { name: "Books", exact: true }).click();
  await expect(
    menu.getByRole("heading", { name: "Featured", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({ path: "test-results/books-mega-mobile.png" });
  await menu
    .getByRole("link", { name: "Shop All Non-Fiction", exact: true })
    .click();
  await expect(page).toHaveURL(/\/books\?category=nonfiction$/);
  await expect(
    page.getByRole("navigation", { name: "Shop categories" }),
  ).toBeHidden();
});
