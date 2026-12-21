import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
const backend = "http://127.0.0.1:8000/api/v1";
test.use({ viewport: { width: 393, height: 852 } });

test("both shelves slide automatically without arrow controls", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(mobile + "/shop");
  for (const label of ["trending books", "genres"]) {
    const slider = page.getByLabel(label + " slider", { exact: true });
    await expect(slider).toBeAttached();
    await expect(
      page.getByRole("button", { name: "Next " + label, exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Previous " + label, exact: true }),
    ).toHaveCount(0);
    await expect
      .poll(() => slider.evaluate((element) => element.scrollLeft), {
        timeout: 10000,
      })
      .toBeGreaterThan(0);
  }
});

test("home uses the real catalog and categories, and opens the selected book", async ({
  page,
  request,
}) => {
  const response = await request.get(
    `${backend}/books?territory=US&currency=USD`,
  );
  expect(response.ok()).toBeTruthy();
  const { data: books } = await response.json();
  const categoryResponse = await request.get(`${backend}/categories`);
  const { data: categories } = await categoryResponse.json();
  await page.goto(`${mobile}/shop`);
  await expect(page.getByRole("heading", { name: "Trending Now" })).toBeVisible(
    { timeout: 90000 },
  );
  for (const book of books)
    await expect(
      page
        .getByLabel("trending books slider", { exact: true })
        .getByRole("button", { name: `View ${book.title}`, exact: true }),
    ).toBeAttached();
  for (const category of categories.slice(0, 5))
    await expect(
      page.getByRole("button", {
        name: `Explore ${category.name}`,
        exact: true,
      }),
    ).toBeAttached();
  await expect(
    page.getByRole("button", { name: "Browse all categories" }),
  ).toBeAttached();
  await expect(
    page.getByRole("tab", { name: "Home", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page.waitForTimeout(1200);
  await page.screenshot({
    path: "test-results/mobile-home.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page
    .getByLabel("trending books slider", { exact: true })
    .getByRole("button", { name: `View ${books[0].title}`, exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/shop/books/${books[0].slug}$`));
});

test("search and category filters query the API, including a genuine empty result", async ({
  page,
}) => {
  await page.goto(`${mobile}/shop`);
  await page
    .getByRole("textbox", { name: "Search books, authors, or topics" })
    .fill("Notes from the Wild");
  await page
    .getByRole("textbox", { name: "Search books, authors, or topics" })
    .press("Enter");
  await expect(page).toHaveURL(/\/shop\/search\?/);
  await expect(
    page.getByRole("button", { name: "View Notes from the Wild", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "View The Quiet Atlas", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "Search books, authors, or topics" })
    .fill("no-matching-book-947632");
  await expect(page.getByText("A new chapter is on its way.")).toBeVisible();
  await page.getByRole("button", { name: "Clear book filters" }).click();
  await page.getByRole("button", { name: "Open book filters" }).click();
  await page.getByRole("radio", { name: "Fiction", exact: true }).click();
  await page.getByRole("radio", { name: "CAD", exact: true }).click();
  const filtered = page.waitForResponse(
    (response) =>
      response.url().includes("/api/v1/books?") &&
      response.url().includes("category=fiction") &&
      response.url().includes("currency=CAD") &&
      response.ok(),
  );
  await page.getByRole("button", { name: "Show matching books" }).click();
  await filtered;
  await expect(
    page.getByRole("heading", { name: "The Bookshop", exact: true }),
  ).toBeVisible();
});

test("banner advances, can pause, and uses published API content", async ({
  page,
}) => {
  await page.route("**/api/v1/home?*", (route) =>
    route.fulfill({
      json: {
        data: {
          banners: [
            { id: 71, title: "Published reading collection", href: "/books" },
            { id: 72, title: "Published author spotlight", href: "/books" },
          ],
          campaigns: [],
          collections: [],
        },
      },
    }),
  );
  await page.goto(`${mobile}/shop`);
  await expect(
    page.getByRole("heading", { name: "Published reading collection" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Published author spotlight" }),
  ).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Pause banner slideshow" }).click();
  await page.waitForTimeout(6500);
  await expect(
    page.getByRole("heading", { name: "Published author spotlight" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Discover now", exact: true }).click();
  await expect(page).toHaveURL(/\/shop\/search/);
});

test("offline catalog has an honest retry state and bottom navigation remains usable", async ({
  page,
}) => {
  await page.route("**/api/v1/books?*", (route) =>
    route.fulfill({ status: 503, json: { message: "Unavailable" } }),
  );
  await page.goto(`${mobile}/shop`);
  await expect(page.getByText("Your books couldn’t be loaded.")).toBeVisible({
    timeout: 20000,
  });
  await expect(
    page.getByRole("button", { name: "Retry loading books" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Bag", exact: true }).click();
  await expect(page).toHaveURL(/\/shop\/cart$/);
  await page.goto(`${mobile}/shop`);
  await page.getByRole("button", { name: "My profile", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("home shelves use published collections and real kids results with cover artwork", async ({
  page,
  request,
}) => {
  const response = await request.get(backend + "/books?limit=48&sort=newest");
  const { data: books } = await response.json();
  expect(books.length).toBeGreaterThan(1);
  await page.route("**/api/v1/home?*", (route) =>
    route.fulfill({
      json: {
        data: {
          banners: [],
          campaigns: [],
          collections: [
            { id: 81, slug: "bestsellers", title: "Bestsellers" },
            { id: 82, slug: "staff-picks", title: "Staff Picks" },
          ],
        },
      },
    }),
  );
  await page.route("**/api/v1/collections/*", (route) =>
    route.fulfill({
      json: {
        data: {
          books: [books[route.request().url().includes("bestsellers") ? 0 : 1]],
        },
      },
    }),
  );
  await page.route("**/api/v1/books?category=children&*", (route) =>
    route.fulfill({ json: { data: [books[1]], meta: { next_cursor: null } } }),
  );
  await page.goto(mobile + "/shop");
  for (const title of [
    "New This Week",
    "Bestsellers",
    "Staff Picks",
    "Kids’ Books",
  ]) {
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeAttached();
  }
  const newest = page.getByLabel("New This Week slider", { exact: true });
  await expect(
    newest.getByRole("button", { name: "View " + books[0].title, exact: true }),
  ).toBeAttached();
  await expect(
    page
      .getByLabel("Bestsellers slider", { exact: true })
      .getByRole("button", { name: /^View / }),
  ).toHaveCount(1);
  const staff = page.getByLabel("Staff Picks slider", { exact: true });
  await expect(
    staff.getByRole("button", { name: "View " + books[1].title, exact: true }),
  ).toBeAttached();
  const kids = page.getByLabel("Kids’ Books slider", { exact: true });
  await expect(
    kids.getByRole("button", { name: "View " + books[1].title, exact: true }),
  ).toBeAttached();
  await expect(
    newest.getByRole("img", { name: books[0].title + " cover", exact: true }),
  ).toBeAttached();
});
