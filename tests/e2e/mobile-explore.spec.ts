import { test, expect, type Page } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test.use({ viewport: { width: 393, height: 852 } });
const books = [
  {
    id: 1,
    title: "Notes from the Wild",
    slug: "notes-from-the-wild",
    synopsis: "A story from the wild.",
    status: "published",
    cover_url: null,
    authors: [{ id: 1, name: "Author Two", slug: "author-two" }],
    editions: [
      {
        sku_id: 101,
        edition_id: 1,
        edition_format: "pdf",
        fulfillment_method: "digital",
        seller: "Test Press",
        currency: "USD",
        amount: "12.50",
      },
    ],
  },
  {
    id: 2,
    title: "Beyond the Blue Hour",
    slug: "beyond-the-blue-hour",
    synopsis: "A coastal story.",
    status: "published",
    cover_url: null,
    authors: [{ id: 2, name: "Author One", slug: "author-one" }],
    editions: [
      {
        sku_id: 102,
        edition_id: 2,
        edition_format: "paperback",
        fulfillment_method: "pod",
        seller: "Test Press",
        currency: "USD",
        amount: "18.99",
      },
    ],
  },
];
async function setup(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/v1/categories", (route) =>
    route.fulfill({
      json: {
        data: ["Fiction", "Business", "Romance", "Children", "Nonfiction"].map(
          (name, index) => ({ id: index + 1, name, slug: name.toLowerCase() }),
        ),
      },
    }),
  );
  await page.route("**/api/v1/home?*", (route) =>
    route.fulfill({
      json: {
        data: {
          banners: [],
          campaigns: [],
          collections: [{ id: 1, slug: "bestsellers", title: "Bestsellers" }],
        },
      },
    }),
  );
  await page.route("**/api/v1/collections/bestsellers?*", (route) =>
    route.fulfill({ json: { data: { books: [books[1]] } } }),
  );
  await page.route("**/api/v1/books?*", (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get("q");
    const results = q
      ? books.filter((book) =>
          book.title.toLowerCase().includes(q.toLowerCase()),
        )
      : url.searchParams.get("category")
        ? books.slice(0, 1)
        : books;
    return route.fulfill({
      json: {
        data: results.map((book) => ({
          ...book,
          editions: book.editions.map((edition) => ({
            ...edition,
            currency: url.searchParams.get("currency") ?? "USD",
            amount:
              url.searchParams.get("currency") === "CAD"
                ? "16.00"
                : edition.amount,
          })),
        })),
        meta: { next_cursor: null },
      },
    });
  });
}

test("Explore has its own hero, genre cards and API-backed book shelves with cart actions", async ({
  page,
}) => {
  await setup(page);
  let payload: Record<string, unknown> = {};
  await page.route("**/api/v1/cart/items", (route) => {
    payload = route.request().postDataJSON();
    return route.fulfill({ json: { data: { saved: true } } });
  });
  await page.goto(mobile + "/shop/search");
  await expect(
    page.getByRole("heading", { name: "Explore", exact: true }),
  ).toBeVisible();
  for (const title of [
    "Popular Genres",
    "Bestselling Books",
    "Recommended for You",
  ])
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeAttached();
  await expect(
    page.getByRole("tab", { name: "Explore", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  const bestselling = page.getByLabel("bestselling books slider", {
    exact: true,
  });
  await expect(
    bestselling.getByRole("button", {
      name: "View Beyond the Blue Hour",
      exact: true,
    }),
  ).toBeAttached();
  await expect(bestselling.getByRole("button", { name: /^View / })).toHaveCount(
    1,
  );
  await bestselling
    .getByRole("button", {
      name: "Add Beyond the Blue Hour to cart",
      exact: true,
    })
    .click();
  await expect(page.getByRole("alert")).toContainText("Added to your cart.");
  expect(payload).toMatchObject({
    sku_id: 102,
    currency: "USD",
    market: "US",
    quantity: 1,
  });
  await expect(page).toHaveURL(/\/shop\/search$/);
  await page
    .getByRole("heading", { name: "Explore", exact: true })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/mobile-explore.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

test("Explore search, genre selection and currency filters preserve catalog navigation", async ({
  page,
}) => {
  await setup(page);
  await page.goto(mobile + "/shop/search");
  await page
    .getByRole("textbox", {
      name: "Search books, authors, or topics",
      exact: true,
    })
    .fill("Notes");
  await page
    .getByRole("textbox", {
      name: "Search books, authors, or topics",
      exact: true,
    })
    .press("Enter");
  await expect(
    page.getByRole("heading", { name: "The Bookshop", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "View Notes from the Wild", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "View Beyond the Blue Hour",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Clear book filters", exact: true })
    .click();
  await page
    .getByRole("button", { name: "See all popular genres", exact: true })
    .click();
  await page.getByRole("radio", { name: "Fiction", exact: true }).click();
  await page.getByRole("radio", { name: "CAD", exact: true }).click();
  await page
    .getByRole("button", { name: "Show matching books", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "The Bookshop", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/^CAD.*16\.00$/)).toBeVisible();
  await page
    .getByRole("button", { name: "View Notes from the Wild", exact: true })
    .click();
  await expect(page).toHaveURL(/\/shop\/books\/notes-from-the-wild$/);
});

test("See All opens the complete catalog and the default discovery layout does not replace Home", async ({
  page,
}) => {
  await setup(page);
  await page.goto(mobile + "/shop/search");
  await page
    .getByRole("button", { name: "See all books", exact: true })
    .click();
  await expect(page).toHaveURL(/all=1/);
  await expect(
    page.getByRole("heading", { name: "The Bookshop", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Home", exact: true }).click();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(
    page.getByRole("heading", { name: "Trending Now", exact: true }),
  ).toBeAttached();
  await expect(
    page.getByRole("heading", { name: "New This Week", exact: true }),
  ).toBeAttached();
  await expect(
    page.getByRole("heading", { name: "Popular Genres", exact: true }),
  ).toHaveCount(0);
});
