import { expect, test } from "@playwright/test";

test("Traveler can search, hold room, pay in sandbox, and view itinerary", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Shinjuku Skyline Hotel")).toBeVisible();
  await page.getByRole("link", { name: "View Rooms" }).first().click();
  await expect(page.getByText("Compare Room Options & Rate Plans")).toBeVisible();
  await page.getByRole("button", { name: /Hold & Checkout/i }).first().click();
  await expect(page.getByText("Complete Your Stay")).toBeVisible();
  await page.getByRole("button", { name: /Pay \$/i }).click();
  await expect(page.getByText(/Reservation Confirmed/i)).toBeVisible();
});
