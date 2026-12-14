import { test, expect } from "@playwright/test";

test("Animate UI fields preserve native validation and submit values; icon tooltips work", async ({
  page,
}) => {
  let submitted: Record<string, string> | undefined;
  await page.route("**/api/auth/login", async (route) => {
    submitted = route.request().postDataJSON();
    return route.fulfill({
      status: 422,
      json: {
        error: {
          code: "VALIDATION",
          message: "Check your sign-in details.",
          fields: {},
        },
      },
    });
  });
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Sign in", exact: true });
  await submit.click();
  expect(submitted).toBeUndefined();
  const email = page.getByLabel("Email", { exact: true });
  await email.fill("animation-reader@example.test");
  await email.focus();
  await expect
    .poll(() =>
      email.evaluate((element) => getComputedStyle(element).boxShadow),
    )
    .not.toBe("none");
  await page
    .getByLabel("Password", { exact: true })
    .fill("AnimationFixture123!");
  await submit.click();
  await expect(page.locator("form [role=alert]")).toContainText(
    "Check your sign-in details.",
  );
  expect(submitted).toMatchObject({
    email: "animation-reader@example.test",
    password: "AnimationFixture123!",
  });
  await page.getByRole("button", { name: "Toggle color theme" }).hover();
  await expect(page.locator(".pine-motion-tooltip").first()).toBeVisible();
  await expect(page.locator(".pine-motion-tooltip").first()).toContainText(
    "Toggle color theme",
  );
});
