import { expect, test } from "@playwright/test";

const PUNE = "lat=18.5204&lng=73.8567";

test.describe("public map", () => {
  test("browse shows services in view with clustered markers", async ({ page }) => {
    await page.goto(`/?${PUNE}`);
    await expect(page.getByText(/\d[\d,]* \+?services in view|services in view/)).toBeVisible();
    await expect(page.locator(".leaflet-marker-icon").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Hide results panel/ })).toBeVisible();
  });

  test("category chip filters the list", async ({ page }) => {
    await page.goto(`/?${PUNE}`);
    const count = page.getByText(/services in view/);
    await expect(count).toBeVisible();
    const before = parseInt((await count.textContent())!.replace(/\D/g, ""), 10);
    const atm = page.getByRole("button", { name: /^ATMs/ }).first();
    await atm.click();
    await expect(atm).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/category=atm/);
    // Services list ATMs as primary or extra category, so fewer results but not only "ATMs" badges.
    await expect.poll(async () => parseInt((await count.textContent())!.replace(/\D/g, ""), 10)).toBeLessThan(before);
  });

  test("nearby search lists numbered results sorted by distance", async ({ page }) => {
    await page.goto(`/nearby?${PUNE}&radius=3`);
    await expect(page.getByText(/services within 3\.0 km/)).toBeVisible();
    await expect(page.getByTestId("distance").first()).toBeVisible();
    const distances = await page.getByTestId("distance").allTextContents();
    expect(distances.length).toBeGreaterThan(3);
    const km = distances.slice(0, 15).map((d) => (d.endsWith(" m") ? parseFloat(d) / 1000 : parseFloat(d)));
    expect([...km].sort((a, b) => a - b)).toEqual(km);
  });

  test("pasting coordinates in search jumps to a nearby search there", async ({ page }) => {
    await page.goto(`/?${PUNE}`);
    const search = page.getByRole("combobox", { name: "Search" });
    await search.fill("19.9975, 73.7898");
    await search.press("Enter");
    await expect(page).toHaveURL(/\/nearby\?lat=19\.99/);
    await expect(page.getByText(/services within/)).toBeVisible();
  });

  test("service page shows details, directions and alternatives", async ({ page }) => {
    await page.goto(`/nearby?${PUNE}&radius=2`);
    await page.locator("aside li button").first().click();
    await page.getByRole("link", { name: "Details" }).first().click();
    await expect(page).toHaveURL(/\/services\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /Directions/ })).toHaveAttribute("href", /google\.com\/maps\/dir/);
    await expect(page.getByText("Nearby alternatives")).toBeVisible();
  });

  test("unknown service shows a friendly message", async ({ page }) => {
    await page.goto("/services/00000000-0000-0000-0000-000000000000");
    await expect(page.getByText("This service is no longer listed")).toBeVisible();
  });

  test("results panel and legend can be minimised", async ({ page }) => {
    await page.goto(`/?${PUNE}`);
    await page.getByRole("button", { name: "Hide results panel" }).click();
    await expect(page.getByText(/Show list/)).toBeVisible();
    await page.getByRole("button", { name: "Show results panel" }).click();
    await expect(page.getByRole("combobox", { name: "Search" })).toBeVisible();
    const legend = page.getByRole("button", { name: "Legend" });
    await legend.click();
    await expect(legend).toHaveAttribute("aria-expanded", "false");
    await legend.click();
  });

  test("API answers through the app with cache headers", async ({ request }) => {
    const first = await request.get(`/api/v1/services/nearby/?${PUNE}&radius_km=1.3`);
    expect(first.ok()).toBeTruthy();
    expect(first.headers()["x-request-id"]).toBeTruthy();
    const again = await request.get(`/api/v1/services/nearby/?${PUNE}&radius_km=1.3`);
    expect(again.headers()["x-cache"]).toBe("HIT");
  });
});
