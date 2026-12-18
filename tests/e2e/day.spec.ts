import { captureShareSheet, expect, mockDatabase, more, ownerAximote, signInAsOwner, test, typePrice, type Ledger } from "./fixtures";

/**
 * A driver's whole day in one run, as Shimmy would use it: quote and share, log the job with no signal and see it send,
 * Today's totals, matching the day's drives, a settings change, an undo and a saved price. All data here is made up.
 */
test("a driver's day, start to finish", async ({ page, context }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  const ledger: Ledger = {
    tables: {
      calc_configs: [{ config: { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6, dailyHours: 8, minivanDefault: false }, updated_at: "2026-11-20T10:00:00Z" }],
      fl2_rentals: [],
      fl2_jobs: [{ id: "j1", business_date: "2026-11-26", pickup: "Borough Park", destination: "JFK", status: "completed", review_state: "confirmed", fare: 85, working_minutes: 90, drive_ids: ["d1"], created_at: "2026-11-26T14:01:00Z" }],
      fl2_segments: [{ id: "d1", job_id: "j1", category: "passenger", source: "aximote", source_key: "csv:1", distance_mi: 18.4, duration_minutes: 45 }],
      fl2_payments: [],
      fl2_route_prices: [],
    },
    writes: [],
  };
  const saved = await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  const shared = await captureShareSheet(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  const community: { path: string; body: unknown }[] = [];
  await page.route("**/rest/v1/proposals**", route => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/rpc/fl_undo_community", async route => {
    community.push({ path: "fl_undo_community", body: route.request().postDataJSON() });
    await route.fulfill({ status: 204, body: "" });
  });
  await ownerAximote(page, route => route.fulfill({ json: { trips: [
    { source_key: "api:v1:p", started_at: "2026-11-26T15:00:00Z", ended_at: "2026-11-26T15:20:00Z", distance_mi: 4, duration_minutes: 20, fuel_gallons: 0.3, origin: "Brooklyn", destination: "Brooklyn" },
    { source_key: "api:v1:q", started_at: "2026-11-26T15:25:00Z", ended_at: "2026-11-26T16:10:00Z", distance_mi: 19, duration_minutes: 45, fuel_gallons: 1.5, origin: "Brooklyn", destination: "Jamaica" },
  ] } }));

  // 1. Quote, pick your rate, share it. Opening the app has already saved the day's new drives, to match later.
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect.poll(() => ledger.writes.map(write => write.table)).toEqual(["fl2_segments"]);
  await page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Your rate\s*\$90/ }).click();
  await page.getByRole("button", { name: "Share" }).click();
  await expect.poll(async () => (await shared()).length).toBe(1);
  await expect.poll(() => [...saved.values()]).toEqual([expect.objectContaining({ amount: "$90" })]);

  // 2. Log the job with no signal; it waits on the phone, then sends when signal returns.
  ledger.offline = true;
  await context.setOffline(true);
  await more(page, "Log job");
  await page.getByRole("dialog", { name: "Log job" }).getByRole("button", { name: "Log", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /1 job waiting to send/ })).toBeVisible();
  expect(ledger.writes.map(write => write.table)).toEqual(["fl2_segments"]);
  ledger.offline = false;
  await context.setOffline(false);
  await expect.poll(() => ledger.writes.map(write => write.table)).toEqual(["fl2_segments", "fl2_jobs", "fl2_payments"]);

  // 3. Today counts both jobs: $85 + $90 in fares.
  await page.getByRole("navigation", { name: "Sections" }).getByRole("tab", { name: "Dashboard" }).click();
  await expect(page.getByRole("heading", { name: "2 jobs" })).toBeVisible();
  await expect(page.getByText("$175").first()).toBeVisible();

  // 4. Match the day's saved drives to the new job, one at a time, and land back on Today with nothing left to match.
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /^Drives from Aximote/ }).click();
  await page.getByRole("dialog", { name: "Thu, Nov 26" }).getByRole("button", { name: "Match 2 drives" }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await expect(match).toContainText("Drive to pickup");
  await match.getByRole("button", { name: "Confirm" }).click();
  await expect(match).toContainText("With passenger");
  await match.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("button", { name: "Drives, all matched" })).toBeVisible();
  await expect.poll(() => ledger.writes.map(write => write.table))
    .toEqual(["fl2_segments", "fl2_jobs", "fl2_payments", "fl2_segments", "fl2_save_actuals", "fl2_segments", "fl2_save_actuals"]);

  // 5. Change a rate in Settings; it's saved to the account.
  await page.getByRole("navigation", { name: "Sections" }).getByRole("tab", { name: "Settings" }).click();
  await page.getByRole("button", { name: "My costs" }).click();
  await page.getByRole("button", { name: /^Rates/ }).click();
  const rates = page.getByRole("dialog", { name: "Rates" });
  await rates.getByLabel("Earnings an hour").fill("45");
  await rates.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => ledger.writes.some(write => write.table === "calc_configs")).toBe(true);

  // 6. Undo a community price from Settings > Pricing, after the phone's confirmation.
  await page.getByRole("dialog", { name: "My costs" }).getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Pricing" }).click();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: /Monsey → Upstate Camp/ }).click();
  await expect.poll(() => community.map(entry => entry.path)).toEqual(["fl_undo_community"]);

  // 7. Type a price and save it as the base price, the public fare for the route, as it's shared.
  await page.getByRole("navigation", { name: "Sections" }).getByRole("tab", { name: "Quote" }).click();
  await page.goto("/?f=Borough%20Park&t=JFK");
  await typePrice(page, "95");
  await page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Save for/ }).click();
  await page.getByRole("menuitemradio", { name: "Base price" }).click();
  await page.getByRole("button", { name: "Save and share" }).click();
  await expect.poll(() => ledger.writes.filter(write => write.table === "fl2_route_prices").map(write => write.row))
    .toEqual([expect.objectContaining({ kind: "base", from_key: "borough park", to_key: "jfk", one_way: 95, round_trip: null })]);
  await expect(page.getByRole("region", { name: "Price" })).toContainText("Base price · One way");
});
