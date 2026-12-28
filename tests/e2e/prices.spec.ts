import { choose, DRIVER_ID, emptyLedger, expect, mockDatabase, OWNER_ID, signInAs, test, typePrice } from "./fixtures";

test("everyone sees Shimmy's base price first, with the calculated price a tap away", async ({ mocked: page }) => {
  await page.route("**/rest/v1/fl2_route_prices**", route =>
    route.fulfill({ json: [{ user_id: OWNER_ID, kind: "base", from_key: "borough park", to_key: "jfk", one_way: 95, round_trip: null }] }));
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 20.6, minutes: 48, tolls: 0 } }));
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$95");
  await expect(price).toContainText("Base price · One way");
  await page.screenshot({ path: "test-results/screens/20-public-price.png", fullPage: true });

  await price.getByRole("button", { name: /^Calculated\s*\$110/ }).click();
  await expect(price).toContainText("$110");
  await expect(price).toContainText("Calculated · One way");
  await price.getByRole("button", { name: /^Base price\s*\$95/ }).click();
  await expect(price).toContainText("Base price · One way");
});

test("a driver types a price and saves it as their own price on Share", async ({ page }) => {
  const ledger = emptyLedger();
  await mockDatabase(page, new Map(), ledger);
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 20.6, minutes: 48, tolls: 0 } }));
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  await page.goto("/?f=Borough%20Park&t=JFK&mv=0");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$110");
  await typePrice(page, "100");
  // Saved as My price unless the menu says otherwise; a driver who isn't the owner has no Base price.
  await price.getByRole("button", { name: /^Save for/ }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["This quote", "My price"]);
  await page.getByRole("menuitemradio", { name: "My price" }).click();
  await page.screenshot({ path: "test-results/screens/21-save-for.png", fullPage: true });
  await page.getByRole("button", { name: "Save and share" }).click();
  await expect.poll(() => ledger.writes.filter(write => write.table === "fl2_route_prices" && write.method === "POST").map(write => write.row))
    .toEqual([expect.objectContaining({ user_id: DRIVER_ID, kind: "mine", from_key: "borough park", to_key: "jfk", one_way: 100, round_trip: null })]);
  await expect(price).toContainText("My price$100");
  await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
});

test("a part typed over is for this quote unless the driver saves it", async ({ page }) => {
  const ledger = emptyLedger();
  await mockDatabase(page, new Map(), ledger);
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 20.6, minutes: 48, tolls: 0 } }));
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  await page.goto("/?f=Borough%20Park&t=JFK&mv=0");
  const price = page.getByRole("region", { name: "Price" });
  await price.getByRole("button", { name: /^Base \$/ }).click();
  await price.getByRole("textbox", { name: "Base" }).fill("40");
  await price.getByRole("textbox", { name: "Base" }).press("Enter");
  // $40 + 20.6 mi × $2.35, to the nearest $5.
  await expect(price).toContainText("$90");
  await expect(price.getByRole("button", { name: "Save for, This quote" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
  await choose(page, "Save for", "My price");
  await page.getByRole("button", { name: "Save and share" }).click();
  await expect.poll(() => ledger.writes.filter(write => write.table === "fl2_route_prices" && write.method === "POST").map(write => write.row))
    .toEqual([expect.objectContaining({ kind: "mine", one_way: 90 })]);
  await expect(price).toContainText("My price$90");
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
  await expect(price).toContainText("My price");
});
