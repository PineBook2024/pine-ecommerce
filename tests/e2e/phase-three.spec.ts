import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const password =
  process.env.TEST_PASSWORD ??
  JSON.parse(readFileSync(".tools/e2e-credentials.json", "utf8")).password;
const dashboard = process.env.TEST_DASHBOARD_URL ?? "http://localhost:3001";
async function login(page: Page) {
  await page.goto(dashboard + "/login");
  await page
    .getByLabel("Email", { exact: true })
    .fill("author-one@example.test");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/login"));
}
test("Phase 3 seller creates edition, uploads privately and sees blocking review checklist", async ({
  page,
}) => {
  test.setTimeout(90000);
  await login(page);
  await page.goto(dashboard + "/seller/books/create");
  const title = "Phase 3 browser draft " + Date.now();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Author", { exact: true }).fill("Browser Author");
  await page
    .getByLabel("Synopsis", { exact: true })
    .fill("A private catalog revision created in a browser acceptance test.");
  await page.getByRole("button", { name: "Create book draft" }).click();
  await page.waitForURL(/\/seller\/books\/\d+$/);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  const workflow = page.getByRole("navigation", { name: "Book workflow" });
  await workflow.getByRole("button", { name: /Editions/ }).click();
  await page.getByRole("button", { name: "Add edition", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Edit pdf/ })).toBeVisible();
  await workflow.getByRole("button", { name: /Book files/ }).click();
  await page.getByRole("button", { name: "Upload a file +" }).click();
  await page
    .getByRole("dialog", { name: "Upload a book file" })
    .locator('input[name="file"]')
    .setInputFiles({
      name: "manuscript.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF"),
    });
  await page.getByRole("button", { name: /Upload securely/ }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "1 file uploaded. Scanning is in progress" }),
  ).toBeVisible();
  await expect(
    page.getByRole("article").filter({
      has: page.getByRole("heading", { name: "Digital manuscript" }),
    }),
  ).toContainText("scanning");
  await page.getByRole("button", { name: "Close upload drawer" }).click();
  await workflow.getByRole("button", { name: /Review/ }).click();
  await expect(
    page.getByRole("button", {
      name: "Submit revision for review",
      exact: true,
    }),
  ).toBeDisabled();
  await expect(
    page.getByText(/A validated master file is required/),
  ).toBeVisible();
  const id = Number(new URL(page.url()).pathname.split("/").pop());
  const draft = await page.request.get(dashboard + "/api/seller/books/" + id);
  const body = await draft.json();
  expect(JSON.stringify(body)).not.toContain("private_storage_key");
  expect(JSON.stringify(body)).not.toContain("object_key");
  const publicResponse = await page.request.get(
    dashboard + "/api/books/" + body.data.book.slug,
  );
  expect(publicResponse.status()).toBe(404);
});
