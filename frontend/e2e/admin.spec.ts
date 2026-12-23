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
    await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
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

  test("password field can be shown and hidden", async ({ browser }) => {
    const ctx = await signedOut(browser);
    const page = await ctx.newPage();
    await page.goto("/admin/login");
    const field = page.getByLabel("Password", { exact: true });
    await field.fill("peek-a-boo");
    await expect(field).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(field).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(field).toHaveAttribute("type", "password");
    await ctx.close();
  });

  test("forgot password sends the same confirmation for any email", async ({ browser }) => {
    const ctx = await signedOut(browser);
    const page = await ctx.newPage();
    await page.goto("/admin/login");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/admin\/forgot-password$/);
    await page.getByLabel("Email").fill(`nobody-${stamp()}@example.com`);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("reset link is on its way");
    await ctx.close();
  });

  test("a broken reset link explains what to do", async ({ browser }) => {
    const ctx = await signedOut(browser);
    const page = await ctx.newPage();
    await page.goto("/admin/reset-password?uid=MQ&token=not-a-real-token");
    await page.getByLabel("New password", { exact: true }).fill("Brand-new-pass-2026");
    await page.getByLabel("Confirm new password").fill("Brand-new-pass-2026");
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page.getByText("This reset link is invalid or has expired.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ask for a new link" })).toBeVisible();
    await ctx.close();
  });

  test("account page shows the profile and checks the current password", async () => {
    await page.getByRole("link", { name: "Account" }).click();
    await expect(page).toHaveURL(/\/admin\/account$/);
    await expect(page.getByTestId("account-username")).toHaveText(ADMIN_USER);
    await page.getByLabel("Current password").fill("not-my-password");
    await page.getByLabel("New password", { exact: true }).fill("Brand-new-pass-2026");
    await page.getByLabel("Confirm new password").fill("Brand-new-pass-2026");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Your current password is incorrect.")).toBeVisible();
  });

  test("wrong password shows a clear message", async ({ browser }) => {
    const ctx = await signedOut(browser);
    const page = await ctx.newPage();
    await page.goto("/admin/login");
    await page.getByLabel("Username").fill(`nobody-${stamp()}`);
    await page.getByLabel("Password", { exact: true }).fill("definitely-wrong");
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
