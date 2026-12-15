import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("all storefront pages share the same responsive global footer", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1666, height: 1000 });
  let reference = "";
  for (const path of [
    "/",
    "/books",
    "/books/notes-from-the-wild",
    "/cart",
    "/login",
    "/register",
  ]) {
    await page.goto(site + path);
    const footer = page.locator(".pine-global-footer");
    await expect(footer).toHaveCount(1);
    const headerBox = await page.locator(".pine-header-main").boundingBox();
    const footerBox = await page
      .locator(".pine-global-footer-inner")
      .boundingBox();
    expect(Math.abs(headerBox!.x - footerBox!.x)).toBeLessThan(1);
    expect(Math.abs(headerBox!.width - footerBox!.width)).toBeLessThan(1);
    await expect(
      footer.getByRole("navigation", { name: "Help & Support" }),
    ).toBeVisible();
    await expect(
      footer.getByRole("navigation", { name: "Services", exact: true }),
    ).toBeVisible();
    await expect(
      footer.getByRole("navigation", { name: "About", exact: true }),
    ).toBeVisible();
    const html = await footer.innerHTML();
    if (!reference) reference = html;
    expect(html, path).toBe(reference);
  }
  const footer = page.locator(".pine-global-footer");
  await footer.scrollIntoViewIfNeeded();
  await footer.screenshot({ path: "test-results/global-footer-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await footer
    .getByRole("textbox", { name: "Your email address" })
    .fill("footer-reader@example.test");
  await footer.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(footer.getByRole("status")).toContainText(
    "Sign in or create an account",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await footer.screenshot({ path: "test-results/global-footer-mobile.png" });
});
