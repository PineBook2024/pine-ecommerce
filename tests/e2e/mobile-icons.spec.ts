import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";

test("shared icons render SVG paths on welcome, authentication and home screens", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [route, icons] of [
    [
      "/",
      [
        "feature-icon-book",
        "feature-icon-headphones",
        "social-icon-google",
        "social-icon-facebook",
        "social-icon-apple",
      ],
    ],
    [
      "/login",
      [
        "auth-icon-mail",
        "auth-icon-lock",
        "auth-icon-eye",
        "social-icon-google",
      ],
    ],
    ["/register", ["auth-icon-mail", "auth-icon-lock", "social-icon-facebook"]],
    ["/forgot-password", ["auth-icon-mail"]],
    [
      "/shop",
      [
        "home-icon-search",
        "home-icon-filter",
        "home-icon-home",
        "home-icon-bell",
      ],
    ],
  ] as const) {
    await page.goto(mobile + route, {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    for (const icon of icons) {
      const svg = page.getByTestId(icon).first();
      await expect(svg).toBeAttached({ timeout: 60000 });
      await expect(svg).toHaveJSProperty("tagName", "svg");
      await expect(svg.locator("path").first()).toHaveAttribute("d", /\S+/);
      const bounds = await svg.boundingBox();
      expect(bounds?.width).toBeGreaterThan(0);
      expect(bounds?.height).toBeGreaterThan(0);
    }
    await expect(page.locator('img[src^="data:image/svg+xml"]')).toHaveCount(0);
  }
});
