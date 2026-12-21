import { expect, test } from "@playwright/test";

test.describe("phone layout", () => {
  test("results live in a bottom sheet that can be minimised", async ({ page }) => {
    await page.goto("/nearby?lat=18.5204&lng=73.8567&radius=2");
    const sheet = page.getByRole("region", { name: "Results" });
    await expect(sheet.getByText(/services within 2\.0 km/)).toBeVisible();
    await page.getByRole("button", { name: "Minimise results" }).click();
    await expect(page.getByRole("button", { name: "Show results" })).toBeVisible();
    await page.getByRole("button", { name: "Show results" }).click();
    await expect(sheet.getByText(/services within/)).toBeVisible();
  });

  test("performance panel starts closed on phones", async ({ page }) => {
    await page.goto("/?lat=18.5204&lng=73.8567");
    await expect(page.getByRole("button", { name: /Show performance panel/ })).toBeVisible();
  });
});
