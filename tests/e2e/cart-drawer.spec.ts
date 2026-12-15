import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("header bag opens a modal drawer, closes with Escape, and View cart navigates", async ({
  page,
}) => {
  await page.goto(site + "/books");
  await page.getByRole("link", { name: /Book bag/ }).click();
  const drawer = page.getByRole("dialog", { name: "Your book bag" });
  await expect(drawer).toBeVisible();
  await expect(page).toHaveURL(/\/books$/);
  await expect(drawer.getByText("A story is waiting for you.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: /Book bag/ }).click();
  await expect(drawer).toBeVisible();
  expect(
    await drawer.evaluate((el) => el.getBoundingClientRect().width),
  ).toBeLessThanOrEqual(391);
  await drawer.getByRole("link", { name: "View cart" }).click();
  await expect(page).toHaveURL(/\/cart\?currency=USD&market=US$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Your book bag" }),
  ).toBeVisible();
});
