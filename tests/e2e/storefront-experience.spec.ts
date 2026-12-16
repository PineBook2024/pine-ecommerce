import { test, expect } from "@playwright/test";
const site = process.env.TEST_STOREFRONT_URL ?? "http://localhost:3240";
test("theme selection persists and Lenis, Motion and the WebGL hero are active", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(site);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("html")).toHaveClass(/lenis/);
  await expect(page.locator(".pine-scroll-progress")).toBeAttached();
  await expect(page.locator(".pine-hero-atmosphere canvas")).toBeVisible({
    timeout: 30000,
  });
  expect(
    await page
      .locator(".pine-hero-atmosphere canvas")
      .evaluate((el: HTMLCanvasElement) => {
        const gl = el.getContext("webgl2");
        return !!gl && !gl.isContextLost();
      }),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(16, 16, 16)",
  );
  await page.waitForTimeout(1000);
  await page.screenshot({
    path: "test-results/pine-home-dark.png",
    fullPage: false,
  });
  await page.mouse.wheel(0, 650);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(150);
  await expect
    .poll(() =>
      page
        .locator(".pine-scroll-progress")
        .evaluate((el) => getComputedStyle(el).transform),
    )
    .not.toBe("none");
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});
test("reduced motion bypasses WebGL and Lenis; no-WebGL browsers keep the hero and navigation", async ({
  browser,
}) => {
  const reduced = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  const page = await reduced.newPage();
  await page.goto(site);
  await expect(page.locator(".pine-home-hero")).toBeVisible();
  await expect(page.locator("html")).not.toHaveClass(/lenis/);
  await expect(page.locator(".pine-hero-atmosphere canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/pine-home-dark-mobile.png",
    fullPage: false,
  });
  await reduced.close();
  const fallback = await browser.newContext();
  await fallback.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      type: string,
      ...args: unknown[]
    ) {
      if (
        type === "webgl" ||
        type === "webgl2" ||
        type === "experimental-webgl"
      )
        return null;
      return Reflect.apply(get, this, [type, ...args]);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  const safe = await fallback.newPage();
  await safe.goto(site);
  await expect(
    safe.getByRole("link", { name: "Find Your Next Read", exact: true }),
  ).toBeVisible();
  await expect(
    safe.locator(".pine-home-hero .is-current video"),
  ).toHaveAttribute("src", "/brand/banner-video-1.mp4");
  await safe.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(safe.locator("html")).toHaveAttribute("data-theme", "dark");
  await fallback.close();
});
