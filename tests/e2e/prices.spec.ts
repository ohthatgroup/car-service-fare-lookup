import { DRIVER_ID, emptyLedger, expect, mockDatabase, OWNER_ID, signInAs, test } from "./fixtures";

test("everyone sees Shimmy's saved price first, and can switch to the sheet's", async ({ mocked: page }) => {
  await page.route("**/rest/v1/fl2_route_prices**", route =>
    route.fulfill({ json: [{ user_id: OWNER_ID, from_key: "borough park", to_key: "jfk", one_way: 95, round_trip: null }] }));
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$95");
  await expect(price).toContainText("One way · public price");
  await page.screenshot({ path: "test-results/screens/20-public-price.png", fullPage: true });

  await price.getByRole("button", { name: /^Price,/ }).click();
  await page.getByRole("menuitemradio", { name: "Sheet price · $85" }).click();
  await expect(price).toContainText("$85");
  await expect(price).toContainText("One way · fare sheet");
});

test("a driver sets their own price for a route with none, and only they see it", async ({ page }) => {
  const ledger = emptyLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  await page.goto("/?f=Borough%20Park&t=Nowhere");
  await expect(page.getByText("No price")).toBeVisible();
  await page.getByRole("button", { name: "Set a price" }).click();
  const sheet = page.getByRole("dialog", { name: "Set a price" });
  await sheet.getByLabel("One way").fill("120");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => ledger.writes.filter(write => write.table === "fl2_route_prices").map(write => write.row))
    .toEqual([expect.objectContaining({ user_id: DRIVER_ID, from_key: "borough park", to_key: "nowhere", one_way: 120, round_trip: null })]);
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$120");
  await expect(price).toContainText("your price");
});
