import { test, expect, type Page } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8083";
test.use({ viewport: { width: 393, height: 852 } });

async function library(page: Page, failure = false) {
  let fail = failure;
  const requests: string[] = [];
  const editions = [
    {
      id: 21,
      title: "Notes from the Wild",
      edition_id: 11,
      edition_format: "pdf",
      status: "active",
      granted_at: "2026-10-01T12:00:00Z",
      file_version_id: 4,
      download_allowed: true,
      access_message: "Download to save or share your purchased file.",
    },
    {
      id: 22,
      title: "The Quiet Atlas",
      edition_id: 12,
      edition_format: "audiobook",
      status: "active",
      granted_at: "2026-10-02T12:00:00Z",
      file_version_id: 5,
      download_allowed: true,
      access_message: "Download to save or share your purchased file.",
    },
    {
      id: 23,
      title: "Beyond the Blue Hour",
      edition_id: 13,
      edition_format: "epub",
      status: "revoked",
      granted_at: "2026-10-03T12:00:00Z",
      file_version_id: 6,
      download_allowed: false,
      access_message: "Access revoked: refund",
    },
  ];
  let downloads = 0;
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/notifications"))
      return route.fulfill({
        json: { data: { data: [], current_page: 1, last_page: 1 } },
      });
    if (path.endsWith("auth/login"))
      return route.fulfill({ json: { data: { token: "library-test-token" } } });
    if (path.endsWith("auth/me"))
      return route.fulfill({
        json: {
          data: {
            user: { name: "Reader" },
            roles: ["customer"],
            sellers: [],
            email_verified: true,
          },
        },
      });
    if (path.endsWith("/books")) {
      const q = url.searchParams.get("q");
      return route.fulfill({
        json: {
          data: q
            ? editions
                .filter((item) => item.title === q)
                .map((item) => ({
                  id: item.edition_id,
                  slug: item.title.toLowerCase().replaceAll(" ", "-"),
                  title: item.title,
                  synopsis: "",
                  status: "published",
                  authors: [{ id: 1, name: "Author One", slug: "author-one" }],
                  editions: [{ edition_id: item.edition_id }],
                }))
            : [],
          meta: { next_cursor: null },
        },
      });
    }
    if (path.endsWith("/home"))
      return route.fulfill({
        json: {
          data: {
            collections: [],
            categories: [],
            banners: [],
            promotions: [],
          },
        },
      });
    if (path.endsWith("/library")) {
      requests.push(url.search);
      if (fail)
        return route.fulfill({
          status: 503,
          json: { errors: [{ message: "Service unavailable" }] },
        });
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const active = url.searchParams.get("status") === "active";
      const rows = editions.filter(
        (item) =>
          item.title.toLowerCase().includes(q) &&
          (!active || item.status === "active"),
      );
      const current = Number(url.searchParams.get("page") ?? 1);
      return route.fulfill({
        json: {
          data: {
            data: rows.slice((current - 1) * 2, current * 2),
            current_page: current,
            last_page: Math.max(1, Math.ceil(rows.length / 2)),
            total: rows.length,
            per_page: 2,
          },
        },
      });
    }
    if (path.endsWith("library/21/download")) {
      expect(route.request().headers().authorization).toBe(
        "Bearer library-test-token",
      );
      downloads++;
      return route.fulfill({
        json: {
          data: {
            url: "http://127.0.0.1:8000/api/v1/downloads/library-test?signature=test",
            filename: "notes.pdf",
            mime: "application/pdf",
            bytes: 20,
            expires_at: "2026-12-01T00:00:00Z",
          },
        },
      });
    }
    if (path.endsWith("downloads/library-test")) {
      expect(route.request().headers().authorization).toBe(
        "Bearer library-test-token",
      );
      return route.fulfill({
        contentType: "application/pdf",
        body: "%PDF-1.4\nTest edition",
      });
    }
    if (path.endsWith("/wishlist"))
      return route.fulfill({
        json: {
          data: [
            {
              id: 8,
              title: "Letters from the Coast",
              slug: "letters-from-the-coast",
            },
          ],
        },
      });
    return route.fulfill({ json: { data: [] } });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile + "/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill("reader@example.test");
  await page.getByLabel("Password", { exact: true }).fill("TestPassword123!");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await page.getByRole("tab", { name: "Library", exact: true }).click();
  return {
    requests,
    downloads: () => downloads,
    recover: () => {
      fail = false;
    },
  };
}

test("library uses purchased editions, format tabs, search, pagination and protected downloads", async ({
  page,
}) => {
  const state = await library(page);
  await expect(page.getByRole("heading", { name: "My Library" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Notes from the Wild", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Author One", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Audiobooks", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Notes from the Wild", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("The Quiet Atlas", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "All Books", exact: true }).click();
  await page.getByRole("button", { name: "Load more books" }).click();
  await expect(
    page.getByRole("heading", { name: "Beyond the Blue Hour", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Open Beyond the Blue Hour",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", {
      name: "Options for Beyond the Blue Hour",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("Access revoked: refund", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close library dialog" }).click();
  await page.getByRole("button", { name: "Library filters" }).click();
  await page.getByRole("checkbox", { name: "Active purchases only" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.getByText("Beyond the Blue Hour", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open Notes from the Wild", exact: true })
    .click();
  await expect(
    page.getByText("Download prepared.", { exact: false }),
  ).toBeVisible();
  expect(state.downloads()).toBe(1);
  await page.getByLabel("Search your library", { exact: true }).fill("Atlas");
  await expect
    .poll(() => state.requests.some((value) => value.includes("q=Atlas")))
    .toBeTruthy();
  await expect(
    page.getByRole("heading", { name: "Notes from the Wild", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Clear library search" }).click();
  await page.getByRole("tab", { name: "Downloaded", exact: true }).click();
  await expect(
    page.getByText("Saved files are managed", { exact: false }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Wishlist", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "View Letters from the Coast" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "All Books", exact: true }).click();
  await page.screenshot({
    path: "test-results/mobile-library.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

test("library reports API errors and can retry", async ({ page }) => {
  const state = await library(page, true);
  await expect(
    page.getByText("Couldn’t load your library", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  state.recover();
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Notes from the Wild", exact: true }),
  ).toBeVisible();
});
