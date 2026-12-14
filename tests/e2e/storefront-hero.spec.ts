import { test, expect } from "@playwright/test";

test("hero types its heading, rotates stories and supports manual controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  const hero = page.getByRole("region", { name: "Featured bookshop stories" });
  await expect(hero).toHaveAttribute("data-slide", "1");
  await expect(hero.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "Good Books. Brighter Days.",
  );
  await expect(
    hero.getByRole("link", { name: "Find Your Next Read" }),
  ).toHaveAttribute("href", "/books");
  const typed = hero
    .locator(".pine-type-line > span[aria-hidden=true]")
    .first();
  await expect(typed).toHaveText("Brighter Days.");
  await expect
    .poll(() =>
      hero
        .locator(".is-current img")
        .evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  expect((await hero.boundingBox())!.height).toBeGreaterThanOrEqual(640);
  await expect(hero.locator(".pine-slider-navigation")).toHaveCount(0);
  await expect(typed).not.toHaveText("Brighter Days.", { timeout: 5000 });
  await expect(typed).toHaveText("Brighter Days.");
  await hero.screenshot({ path: "test-results/storefront-hero-desktop.png" });
  await hero.hover();
  await expect(hero).toHaveAttribute("data-slide", "2", { timeout: 12000 });
  await hero.focus();
  await page.keyboard.press("ArrowRight");
  await expect(hero).toHaveAttribute("data-slide", "3");
  await page.keyboard.press("ArrowLeft");
  await expect(hero).toHaveAttribute("data-slide", "2");
  await hero.getByRole("button", { name: "Show The reading room" }).click();
  await expect(hero).toHaveAttribute("data-slide", "1");
  await expect(
    hero.getByRole("button", { name: "Show The reading room" }),
  ).toHaveAttribute("aria-current", "true");
});

test("mobile hero fits the screen and honors reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const hero = page.getByRole("region", { name: "Featured bookshop stories" });
  await expect(hero).toHaveAttribute("data-rotation", "paused");
  await expect
    .poll(() =>
      hero
        .locator(".pine-type-line")
        .evaluate((element) => getComputedStyle(element).animationName),
    )
    .toBe("none");
  await expect
    .poll(() =>
      hero
        .locator(".is-current img")
        .evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await hero.screenshot({ path: "test-results/storefront-hero-mobile.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await hero.getByRole("button", { name: "Show Your next chapter" }).click();
  await expect(hero).toHaveAttribute("data-slide", "2");
  await hero
    .getByRole("button", { name: "Show Thoughtful discoveries" })
    .click();
  await expect(hero).toHaveAttribute("data-slide", "3");
  await expect
    .poll(() =>
      hero
        .locator(".is-current img")
        .evaluate((element) => (element as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
