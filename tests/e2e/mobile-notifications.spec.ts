import { test, expect } from "@playwright/test";
const mobile = process.env.TEST_MOBILE_URL ?? "http://localhost:8082";
test.use({ viewport: { width: 393, height: 852 } });

test("notifications filter real API records and mark every page as read", async ({
  page,
}) => {
  const records = [
    {
      id: "order",
      created_at: new Date().toISOString(),
      read_at: null as string | null,
      data: {
        title: "Order Confirmed",
        message: "Your order is being prepared.",
        path: "/account/orders/44",
      },
    },
    {
      id: "offer",
      created_at: new Date(Date.now() - 86400000).toISOString(),
      read_at: null as string | null,
      data: JSON.stringify({
        title: "Special Offer",
        message: "Explore this week’s book offers.",
        path: "https://untrusted.example",
      }),
    },
    {
      id: "book",
      created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      read_at: null as string | null,
      data: {
        title: "Library Update",
        message: "A new book is available.",
        path: "/account/library",
      },
    },
  ];
  const marked: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/books"))
      return route.fulfill({ json: { data: [], meta: { next_cursor: null } } });
    if (url.pathname.endsWith("/home"))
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
    if (url.pathname.endsWith("auth/login"))
      return route.fulfill({
        json: { data: { token: "notifications-test-token" } },
      });
    if (url.pathname.endsWith("auth/me"))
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
    if (url.pathname.endsWith("/notifications")) {
      const current = Number(url.searchParams.get("page") ?? 1);
      return route.fulfill({
        json: {
          data: {
            data: current === 1 ? records.slice(0, 2) : records.slice(2),
            current_page: current,
            last_page: 2,
          },
        },
      });
    }
    const match = url.pathname.match(/notifications\/([^/]+)\/read$/);
    if (match) {
      marked.push(match[1]);
      const record = records.find((item) => item.id === match[1]);
      if (record) record.read_at = new Date().toISOString();
      return route.fulfill({ json: { data: { saved: true } } });
    }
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
  await page
    .getByRole("button", { name: "Notifications", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /^Notifications(?: \(\d+\))?$/ }),
  ).toBeVisible();
  await expect(
    page.getByText("Order Confirmed", { exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Promotions", exact: true }).click();
  await expect(page.getByText("Order Confirmed", { exact: true })).toHaveCount(
    0,
  );
  await page
    .getByRole("button", { name: "Special Offer, unread", exact: true })
    .click();
  await expect.poll(() => marked.includes("offer")).toBeTruthy();
  await expect(page).toHaveURL(/\/account\/notifications$/);
  await page.getByRole("tab", { name: "All", exact: true }).click();
  await page
    .getByRole("button", { name: "Mark all as read", exact: true })
    .click();
  await expect
    .poll(() => marked.includes("order") && marked.includes("book"))
    .toBeTruthy();
  await expect(
    page.getByRole("button", { name: "Order Confirmed", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Load more notifications" }).click();
  await expect(page.getByText("Library Update", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "test-results/mobile-notifications.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
