import { test, expect } from "@playwright/test";
import { createServer, type Server } from "node:http";
import type { Category } from "@books/api-client";
import { startMockSites } from "./mock-next-sites";
test.setTimeout(120000);
let server: Server;
let stopSites: (() => Promise<void>) | undefined;
let categories: Category[] = [];
const me = {
  user: {
    id: 1,
    name: "Super Admin",
    email: "admin@example.test",
    email_verified_at: "2026-01-01",
  },
  permissions: ["operations.read", "cms.manage", "access.manage"],
  roles: ["super_admin"],
  mfa_confirmed: true,
  sellers: [
    {
      id: 1,
      display_name: "Pine Press",
      status: "approved",
      membership_status: "active",
    },
  ],
};
test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PATCH,DELETE,OPTIONS",
    );
    if (
      req.method === "OPTIONS" ||
      req.url?.startsWith("/sanctum/csrf-cookie")
    ) {
      res.statusCode = 204;
      res.end();
      return;
    }
    const url = new URL(req.url ?? "/", "http://localhost:3379");
    const path = url.pathname.replace("/api/v1/", "");
    let data: unknown = [];
    if (path === "auth/me") data = me;
    if (path === "admin/dashboard" || path === "seller/dashboard")
      data = { seller: { id: 1 } };
    if (path === "home") data = { banners: [], collections: [], campaigns: [] };
    if (path === "categories")
      data = categories.filter(
        (item) =>
          item.active && (!url.searchParams.has("home") || item.show_on_home),
      );
    if (path === "seller/catalog-options")
      data = {
        categories: categories
          .filter((item) => item.active)
          .map(({ id, name }) => ({ id, name })),
        publishers: [],
      };
    if (path === "seller/books/4")
      data = {
        id: 4,
        version: 1,
        revision_number: 1,
        active_revision_id: null,
        status: "draft",
        book: {
          id: 4,
          title: "My new book",
          language: "en",
          synopsis: "A new chapter.",
        },
        category_ids: [],
        contributors: [{ name: "An Author", role: "author" }],
        editions: [],
        rights: [],
        files: [],
      };
    if (path.endsWith("/validation"))
      data = { valid: false, issues: {}, version: 1 };
    if (path === "admin/categories") {
      if (req.method === "POST") {
        let body = "";
        for await (const chunk of req) body += chunk;
        const input = JSON.parse(body);
        const item = { ...input, id: 1, image_url: null } as Category;
        categories.push(item);
        data = item;
      } else data = categories;
    }
    if (path === "admin/categories/1") {
      if (req.method === "DELETE") {
        categories = [];
        data = { id: 1 };
      } else if (req.method === "PATCH") {
        let body = "";
        for await (const chunk of req) body += chunk;
        categories[0] = { ...categories[0], ...JSON.parse(body) };
        data = categories[0];
      }
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        data,
        meta: { next_cursor: null, total: 0, current_page: 1, last_page: 1 },
      }),
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(3379, "127.0.0.1", resolve),
  );
  stopSites = await startMockSites(3379);
});
test.afterAll(async () => {
  await stopSites?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
test("super admin CRUD stays consistent across website, mobile and seller dropdown", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1395, height: 950 });
  await page.goto("http://localhost:3341/admin/categories");
  await page
    .getByRole("button", { name: "Add category +", exact: true })
    .click();
  await page.getByLabel("Category name", { exact: true }).fill("Poetry Nights");
  await expect(page.getByLabel(/^Slug/)).toHaveValue("poetry-nights");
  await page
    .getByLabel("Description", { exact: true })
    .fill("A poem for every chapter.");
  await page
    .getByRole("button", { name: "Save category", exact: true })
    .click();
  await expect(
    page.locator("tbody").getByText("Poetry Nights", { exact: true }),
  ).toBeVisible();
  const website = await context.newPage();
  await website.goto("http://localhost:3342");
  const webCategory = website
    .locator(".pine-category-strip")
    .getByRole("link", { name: /Poetry Nights/ });
  await expect(webCategory).toHaveAttribute(
    "href",
    "/books?category=poetry-nights",
  );
  const mobile = await context.newPage();
  await mobile.route("**/api/v1/**", async (route) => {
    const target = new URL(route.request().url());
    target.host = "127.0.0.1:3379";
    await route.fulfill({
      response: await route.fetch({ url: target.toString() }),
    });
  });
  await mobile.setViewportSize({ width: 393, height: 852 });
  await mobile.emulateMedia({ reducedMotion: "reduce" });
  await mobile.goto("http://localhost:8082/shop");
  await expect(
    mobile.getByRole("button", { name: "Browse Poetry Nights", exact: true }),
  ).toBeVisible();
  await mobile
    .getByRole("button", { name: "Browse Poetry Nights", exact: true })
    .click();
  await expect(mobile).toHaveURL(/category=poetry-nights/);
  const seller = await context.newPage();
  await seller.goto("http://localhost:3341/seller/books/4");
  await expect(
    seller
      .locator('select[name="categories"]')
      .getByRole("option", { name: "Poetry Nights", exact: true }),
  ).toBeAttached();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page
    .getByLabel("Category name", { exact: true })
    .fill("Poetry Evenings");
  await page
    .getByRole("button", { name: "Save category", exact: true })
    .click();
  await expect(
    page.locator("tbody").getByText("Poetry Evenings", { exact: true }),
  ).toBeVisible();
  await website.reload();
  await expect(
    website
      .locator(".pine-category-strip")
      .getByText("Poetry Evenings", { exact: true }),
  ).toBeVisible();
  await mobile.goto("http://localhost:8082/shop");
  await expect(
    mobile.getByRole("button", { name: "Browse Poetry Evenings", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/admin-categories.png",
    fullPage: true,
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await website.reload();
  await expect(website.locator(".pine-category-strip a")).toHaveCount(0);
  await mobile.reload();
  await expect(
    mobile.getByRole("button", { name: "Browse Poetry Evenings", exact: true }),
  ).toHaveCount(0);
  await seller.reload();
  await expect(
    seller
      .locator('select[name="categories"]')
      .getByRole("option", { name: "Poetry Evenings", exact: true }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});
