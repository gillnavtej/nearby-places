import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";

const ADMIN_USER = process.env.E2E_ADMIN_USER || "admin";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || "admin12345"; // local/CI test account only
const stamp = () => `${Date.now().toString(36)}`;
const signedOut = (browser: Browser) => browser.newContext({ storageState: { cookies: [], origins: [] } });

test.describe("admin", () => {
  // One signed-in tab shared by all admin tests: sessions rotate on refresh, and sign-in is rate limited.
  test.describe.configure({ mode: "serial" });
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    await page.goto("/admin/login");
    await page.getByLabel("Username").fill(ADMIN_USER);
    await page.getByLabel("Password").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/admin$/);
  });

  test.afterAll(async () => {
    await page.context().close();
  });
  test("signed-out visitors are sent to the login page", async ({ browser }) => {
    const ctx = await signedOut(browser);
    const page = await ctx.newPage();
    await page.goto("/admin/services");
    await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fservices/);
    await ctx.close();
  });

  test("wrong password shows a clear message", async ({ browser }) => {
    const ctx = await signedOut(browser);
    const page = await ctx.newPage();
    await page.goto("/admin/login");
    await page.getByLabel("Username").fill(`nobody-${stamp()}`);
    await page.getByLabel("Password").fill("definitely-wrong");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("form [role=alert]")).toContainText(/incorrect|Too many/);
    await ctx.close();
  });

  test("dashboard shows totals", async () => {
    await page.goto("/admin");
    await expect(page.getByText("Active services")).toBeVisible();
    await expect(page.getByText("Services by category")).toBeVisible();
  });

  test("add, delete with undo, and restore a service", async () => {
    const name = `E2E Clinic ${stamp()}`;
    await page.goto("/admin/services/new");
    // Categories load after the page; wait for them before picking one (slow CI runners).
    await expect(page.locator('#cat option[value="hospital"]')).toHaveCount(1, { timeout: 20_000 });
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByLabel("Primary category").selectOption("hospital");
    await page.getByLabel("Latitude").fill("18.5301");
    await page.getByLabel("Longitude").fill("73.8471");
    await page.getByLabel("Rating").fill("4.4");
    await page.getByRole("button", { name: "Add service" }).click();
    await expect(page).toHaveURL(/\/admin\/services$/);

    await page.getByLabel("Search services").fill(name);
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Restored")).toBeVisible();
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();

    // Clean up: delete for real.
    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  });

  test("form validation catches bad coordinates", async () => {
    await page.goto("/admin/services/new");
    await expect(page.locator('#cat option[value="atm"]')).toHaveCount(1, { timeout: 20_000 });
    await page.getByLabel("Name", { exact: true }).fill("Bad coords");
    await page.getByLabel("Primary category").selectOption("atm");
    await page.getByLabel("Latitude").fill("18,52");
    await page.getByLabel("Longitude").fill("73.85");
    await page.getByRole("button", { name: "Add service" }).click();
    await expect(page.getByText("Use a dot for decimals")).toBeVisible();
  });

  test("bulk upload previews problems, imports, and gives an error report", async () => {
    await page.goto("/admin/upload");
    const file = path.resolve(__dirname, "../../sample_data/services_with_errors.csv");
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(page.getByText("30 rows")).toBeVisible();
    await expect(page.getByText(/^\d+ with problems/)).toBeVisible();
    await page.getByRole("button", { name: /^Import \d+ rows/ }).click();
    await expect(page.getByText("Import finished")).toBeVisible({ timeout: 30_000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Error report" }).first().click();
    expect((await download).suggestedFilename()).toMatch(/errors\.csv$/);
  });

  test("a visitor report reaches the admin queue and can be resolved", async ({ request }) => {
    const nearby = await request.get("/api/v1/services/nearby/?lat=19.9975&lng=73.7898&radius_km=10&limit=50");
    const { results } = await nearby.json();
    const target = results[Math.floor(Math.random() * results.length)];
    const note = `e2e ${stamp()}`;
    await page.goto(`/services/${target.id}`);
    await page.getByRole("button", { name: "Report an issue" }).click();
    await page.getByLabel("Wrong details").check();
    await page.getByPlaceholder("Anything else? (optional)").fill(note);
    await page.getByRole("button", { name: "Send report" }).click();

    await page.goto("/admin/reports");
    const row = page.locator("li", { hasText: note });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Resolve" }).click();
    await expect(page.locator("li", { hasText: note })).toHaveCount(0);
  });

  test("categories can be added and deleted", async () => {
    const name = `E2E Cat ${stamp()}`;
    await page.goto("/admin/categories");
    await page.getByRole("button", { name: "Add category" }).click();
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    // Check the list row, not the "Added …" notification that also shows the name.
    const row = page.locator("main li", { hasText: name });
    await expect(row).toBeVisible();
    await page.getByRole("button", { name: `Delete ${name}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(row).toHaveCount(0);
  });
});
