import { test, expect } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { startMockSites } from "./mock-next-sites";
test.setTimeout(120000);
const site = "http://localhost:3341";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64",
);
const draft = {
  id: 4,
  seller_id: 1,
  book_id: 4,
  status: "draft",
  version: 1,
  revision_number: 2,
  active_revision_id: 1,
  book: {
    id: 4,
    title: "Shattered Without A Break",
    synopsis: "An independent story.",
    language: "en",
    slug: "shattered-without-a-break",
  },
  contributors: [{ name: "Wyatt O'Brien", role: "author" }],
  category_ids: [],
  editions: [
    {
      id: 6,
      sku_id: 6,
      edition_format: "pdf",
      edition_label: "eBook PDF",
      status: "draft",
      specifications: {},
    },
  ],
  rights: [],
  files: [
    {
      id: 1,
      edition_id: 6,
      file_role: "master",
      version: 1,
      mime: "application/pdf",
      size: 10000,
      hash: "abc",
      scanning_status: "clean",
      validation_status: "validated",
      alt_text: null as string | null,
    },
  ],
};
const me = {
  user: {
    id: 1,
    name: "Wyatt O'Brien",
    email: "writer@example.test",
    email_verified_at: "2026-01-01",
  },
  permissions: [],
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
let server: Server;
let stopSites: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const path = req.url?.split("?")[0];
    if (path?.includes("/fixture-image/")) {
      res.setHeader("Content-Type", "image/png");
      res.end(png);
      return;
    }
    const publicBook = {
      id: 4,
      slug: "shattered-without-a-break",
      title: draft.book.title,
      synopsis: draft.book.synopsis,
      status: "published",
      cover_url: "http://127.0.0.1:3369/fixture-image/cover",
      cover_alt_text: "Main cover photo",
      authors: [{ id: 1, name: "Wyatt", slug: "wyatt" }],
      editions: [
        {
          edition_id: 6,
          sku_id: 6,
          edition_format: "pdf",
          fulfillment_method: "digital",
          currency: "USD",
          amount: "59.99",
        },
      ],
      reviews: [],
      images: [
        {
          id: 2,
          url: "http://127.0.0.1:3369/fixture-image/back",
          alt_text: "Back cover photo",
        },
        {
          id: 3,
          url: "http://127.0.0.1:3369/fixture-image/inside",
          alt_text: "Inside pages photo",
        },
      ],
    };
    let data: unknown = path?.endsWith("books/shattered-without-a-break")
      ? publicBook
      : ["/api/v1/wishlist", "/api/v1/books", "/api/v1/categories"].includes(
            path ?? "",
          )
        ? []
        : path?.endsWith("auth/me")
          ? me
          : path?.endsWith("seller/dashboard")
            ? { seller: { id: 1 } }
            : draft;
    if (path === "/api/v1/books")
      data = [
        publicBook,
        {
          ...publicBook,
          id: 5,
          slug: "single-cover",
          title: "Single Cover Book",
          images: [],
        },
      ];
    if (path === "/api/v1/home")
      data = { banners: [], collections: [], campaigns: [] };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ data }));
  });
  await new Promise<void>((resolve) =>
    server.listen(3369, "127.0.0.1", resolve),
  );
  stopSites = await startMockSites(3369);
});
test.afterAll(async () => {
  await stopSites?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
test("vertical workflow, file preview, multiple gallery uploads, replace and delete", async ({
  page,
}) => {
  let nextId = 2;
  let version = 1;
  let files = [...draft.files];
  let kind = "master";
  let firstScanUnavailable = true;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/", "");
    const method = route.request().method();
    let data: unknown = {};
    if (path === "seller/books/4") data = { ...draft, version, files };
    if (path.endsWith("/validation"))
      data = { valid: false, issues: {}, version, pod_eligibility: "pending" };
    if (path.endsWith("/reviews")) data = [];
    if (path === "seller/catalog-options")
      data = { categories: [], publishers: [] };
    if (path.endsWith("/preview")) {
      const file = files.find((item) => item.id === Number(path.split("/")[2]));
      if (file?.file_role === "gallery") {
        await route.fulfill({ body: png, contentType: "image/png" });
        return;
      }
      await route.fulfill({
        body: "%PDF-1.4\n%%EOF",
        contentType: "application/pdf",
      });
      return;
    }
    if (path === "seller/files/upload-intents") {
      kind = route.request().postDataJSON().kind;
      version++;
      data = {
        id: "intent",
        upload_path: "/seller/files/intent/upload",
        method: "POST",
        version,
      };
    }
    if (path === "seller/files/intent/upload") {
      const body = route.request().postDataBuffer()?.toString() ?? "";
      const replace = body.match(/name="replace_file_id"\r\n\r\n(\d+)/)?.[1];
      if (replace) files = files.filter((file) => file.id !== Number(replace));
      const file = {
        id: nextId++,
        edition_id: 6,
        file_role: kind,
        version: 2,
        mime: kind === "gallery" ? "image/png" : "application/pdf",
        size: 4000,
        hash: "abc",
        scanning_status: "pending",
        validation_status: "scanning",
        alt_text: kind === "gallery" ? "Inside pages" : null,
      };
      files.push(file);
      version++;
      data = { id: file.id, version };
    }
    if (path.endsWith("/complete")) {
      const file = files.find((item) => item.id === Number(path.split("/")[2]));
      if (file?.file_role === "gallery") {
        if (firstScanUnavailable) {
          firstScanUnavailable = false;
          data = {
            id: file.id,
            scanning_status: "pending",
            validation_status: "scanning",
            scan_error: "Scanner temporarily unavailable. Use Retry scan.",
          };
        } else {
          file.scanning_status = "clean";
          file.validation_status = "validated";
          data = {
            id: file.id,
            scanning_status: "clean",
            validation_status: "validated",
            scan_error: null,
          };
        }
      }
    }
    if (method === "DELETE") {
      const id = Number(path.split("/").at(-1));
      files = files.filter((file) => file.id !== id);
      version++;
      data = { id, version };
    }
    await route.fulfill({ json: { data } });
  });
  await page.setViewportSize({ width: 1395, height: 950 });
  await page.goto(site + "/seller/books/4");
  await page.getByRole("button", { name: /Book files Cover/ }).click();
  const nav = await page
    .getByRole("navigation", { name: "Book workflow" })
    .boundingBox();
  const content = await page.locator(".studio-content").boundingBox();
  expect(nav!.x + nav!.width).toBeLessThan(content!.x);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTitle("Book PDF preview")).toBeVisible();
  await page.getByRole("button", { name: "Close preview" }).click();
  await page
    .getByRole("button", { name: "Upload images +", exact: true })
    .click();
  await page.getByLabel("Image description").fill("Inside pages");
  await page.locator('input[type="file"]').setInputFiles([
    { name: "inside-one.png", mimeType: "image/png", buffer: png },
    { name: "inside-two.png", mimeType: "image/png", buffer: png },
  ]);
  await page
    .getByRole("button", { name: "Upload securely", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "2 files uploaded." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close upload drawer" }).click();
  await expect(page.locator(".studio-gallery-card")).toHaveCount(2);
  await page
    .locator(".studio-gallery-card")
    .first()
    .getByRole("button", { name: "Retry scan", exact: true })
    .click();
  await expect(
    page
      .locator(".studio-gallery-card")
      .first()
      .getByRole("button", { name: "Preview", exact: true }),
  ).toBeEnabled();
  await page
    .locator(".studio-file-card")
    .getByRole("button", { name: "Edit / replace" })
    .click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "corrected.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF"),
  });
  await page.getByRole("button", { name: "Upload replacement" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "1 file uploaded." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close upload drawer" }).click();
  expect(files.some((file) => file.id === 1)).toBeFalsy();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .locator(".studio-gallery-card")
    .first()
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(page.locator(".studio-gallery-card")).toHaveCount(1);
  await page.locator(".studio-header").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/seller-book-files-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Upload images +" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.locator(".studio-header").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/seller-book-files-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("product gallery uses distinct uploaded images for thumbnails and arrows", async ({
  page,
}) => {
  await page.goto("http://localhost:3342/books/shattered-without-a-break");
  const gallery = page.getByRole("region", {
    name: draft.book.title + " image gallery",
  });
  await expect(gallery.locator(".pine-gallery-thumbnails button")).toHaveCount(
    3,
  );
  await gallery
    .getByRole("button", { name: "Back cover photo", exact: true })
    .click();
  await expect(gallery.locator(".pine-gallery-stage img")).toHaveAttribute(
    "src",
    /fixture-image\/back/,
  );
  await gallery.getByRole("button", { name: "Next product image" }).click();
  await expect(gallery.locator(".pine-gallery-stage img")).toHaveAttribute(
    "src",
    /fixture-image\/inside/,
  );
  await gallery.getByRole("button", { name: "Next product image" }).click();
  await expect(gallery.locator(".pine-gallery-stage img")).toHaveAttribute(
    "src",
    /fixture-image\/cover/,
  );
});

test("product card hover shows the second image and restores the cover on leave", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("http://localhost:3342");
  const cards = page.locator("#new-this-week .pine-book-card");
  const card = cards.first();
  const alternate = card.locator(".pine-card-image-secondary");
  await expect(alternate).toHaveAttribute("data-ready", "true", {
    timeout: 15000,
  });
  await expect(alternate).toHaveCSS("opacity", "0");
  await card.hover();
  await expect(alternate).toHaveCSS("opacity", "1");
  await expect(alternate).toHaveAttribute("src", /fixture-image\/back/);
  await page.mouse.move(0, 0);
  await expect(alternate).toHaveCSS("opacity", "0");
  await expect(cards.nth(1).locator(".pine-card-image-secondary")).toHaveCount(
    0,
  );
  await page.route("**/fixture-image/back", (route) => route.abort());
  await page.reload();
  await expect(card.locator(".pine-card-image-secondary")).toHaveCount(0);
  await expect(card.locator(".pine-book-cover")).toBeVisible();
});
