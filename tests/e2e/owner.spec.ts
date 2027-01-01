import { captureShareSheet, choose, expect, mockDatabase, more, openMinimum, period, ownerAximote, signInAsOwner, test, typePrice, quoteMinimum, type Ledger } from "./fixtures";

const shot = (name: string) => ({ path: `test-results/screens/${name}.png`, fullPage: true });
/** A small JPEG that CI prints for review, like the screen walk's. */
const review = (name: string) => ({ path: `test-results/screens/review/light-${name}.jpg`, type: "jpeg" as const, quality: 80, scale: "css" as const });

function ownerLedger(): Ledger {
  return {
    tables: {
      // Mini van off, so prices read as the sheet's; its own test turns it on.
      calc_configs: [{ config: { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6, minivanDefault: false } }],
      fl2_rentals: [],
      fl2_jobs: [{ id: "j1", business_date: "2026-11-26", pickup: "Borough Park", destination: "JFK", status: "completed", review_state: "confirmed", fare: 85, working_minutes: 90, drive_ids: ["d1"] }],
      fl2_segments: [{ id: "d1", job_id: "j1", category: "passenger", source: "aximote", source_key: "csv:1", distance_mi: 18.4, duration_minutes: 45 }],
    },
    writes: [],
  };
}

test("the trip's minimum is marked on the take-home bar, and the price only follows it when asked", async ({ page }) => {
  const saved = await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  const shared = await captureShareSheet(page);
  await page.goto("/?f=Borough%20Park&t=JFK");

  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$85");
  await expect(price).toContainText("Sheet$85");
  await expect(price.getByRole("group", { name: "Take-home" })).toContainText(/Take-home\$\d+.*Car−\$\d+.*Gas−\$\d/);
  // 1.5 hours at $55.50, plus 18.4 miles of fuel at $0.278, rounded to $5: $90, and $85 is under it.
  const minimum = price.getByRole("button", { name: /^Minimum/ });
  await expect(minimum).toHaveAccessibleName("Minimum $90, more than this price");
  await expect(minimum).toHaveClass(/text-red/);
  await page.screenshot(shot("10-owner-minimum"));
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menu", { name: "More" })).not.toContainText(/rate|miles/i);
  await page.keyboard.press("Escape");
  await typePrice(page, "120");
  await expect(minimum).toHaveAccessibleName("Minimum $90");
  await expect(minimum).not.toHaveClass(/text-red/);

  // Its miles and time open from it, and changing them moves the minimum, not the price.
  const sheet = await openMinimum(page);
  await sheet.getByLabel("Miles").first().fill("50");
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(minimum).toHaveAccessibleName("Minimum $95");
  await expect(price).toContainText("This quote$120");

  await quoteMinimum(page);
  await expect(price).toContainText("Minimum$95");
  await expect(price.getByRole("button", { name: /^Sheet\s*\$85/ })).toBeVisible();

  await page.getByRole("button", { name: "Share" }).click();
  await expect.poll(async () => (await shared()).length).toBe(1);
  await expect.poll(() => [...saved.values()]).toEqual([expect.objectContaining({ amount: "$95" })]);
});

test("the owner types their own price over the minimum: the price changes and shows what they take home", async ({ page }) => {
  await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  await quoteMinimum(page);
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$90");

  await typePrice(page, "120");
  await expect(price).toContainText("$120");
  await expect(price).toContainText("This quote$120");
  const costs = price.getByRole("group", { name: "Take-home" });
  await expect(costs).toContainText(/Gas−\$\d/);
  await expect(costs).toContainText(/Car−\$\d/);
  // No tolls on the trip: no Tolls figure.
  await expect(costs).not.toContainText("Tolls");
  await expect(costs).not.toContainText("hour");
  await expect(price).not.toContainText("Adjusted");

  await more(page, "Log job");
  await expect(page.getByRole("dialog", { name: "Log job" }).getByLabel("Fare")).toHaveValue("120");
});

test("the owner saves a typed price as the base price everyone sees", async ({ page }) => {
  const ledger = ownerLedger();
  ledger.tables.fl2_route_prices = [];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=JFK&trip=round");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$130");
  await typePrice(page, "140");
  await price.getByRole("button", { name: /^Save for/ }).click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["This quote", "My price", "Base price"]);
  await page.getByRole("menuitemradio", { name: "Base price" }).click();
  await page.getByRole("button", { name: "Save and share" }).click();
  await expect.poll(() => ledger.writes.filter(write => write.table === "fl2_route_prices" && write.method === "POST").map(write => write.row))
    .toEqual([expect.objectContaining({ kind: "base", from_key: "borough park", to_key: "jfk", one_way: null, round_trip: 140 })]);
  await expect(price).toContainText("Base price$140");
  await expect(price).toContainText("$140");
});

test("Mini van is on for every quote unless Settings turns it off, and its line comes off one quote", async ({ page }) => {
  const ledger = ownerLedger();
  (ledger.tables.calc_configs?.[0] as { config: Record<string, unknown> }).config.minivanDefault = undefined;
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  // $85 and the sheet's $10 for a mini van.
  await expect(price).toContainText("$95");
  // The minimum leaves the mini van out: it's what the trip costs. Quoted, it takes the $10 as any price does.
  await expect(price.getByRole("button", { name: /^Minimum \$90/ })).toBeVisible();
  await quoteMinimum(page);
  await expect(price).toContainText("$100");
  await expect(price).toContainText("Minivan / SUV (8 passenger)");
  await page.screenshot(shot("10b-owner-rate-minivan"));
  await price.getByRole("button", { name: /^Sheet/ }).click();
  await price.getByRole("button", { name: "Remove Minivan / SUV (8 passenger)" }).click();
  await expect(price).toContainText("$85");
  await expect(price.getByRole("button", { name: /^Minimum \$90/ })).toBeVisible();
  await expect(page).toHaveURL(/mv=0/);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Pricing" }).click();
  await expect(page.getByRole("switch", { name: "On new quotes" })).toBeChecked();
  await page.getByRole("switch", { name: "On new quotes" }).click();
  await expect.poll(() => ledger.writes.find(write => write.table === "calc_configs")?.row).toMatchObject({ config: expect.objectContaining({ minivanDefault: false }) });
});

test("on a route the sheet doesn't list, the owner's own price replaces their rate", async ({ page }) => {
  await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=Scranton%20PA");
  await page.getByRole("button", { name: "Add miles and time" }).click();
  const rate = page.getByRole("dialog", { name: "Minimum" });
  await rate.getByLabel("Miles").first().fill("120");
  await rate.getByRole("group", { name: "Drive time" }).first().getByLabel("Minutes").fill("150");
  await rate.getByRole("button", { name: "Done" }).click();

  await more(page, "Adjust price");
  const sheet = page.getByRole("dialog", { name: "Adjust price" });
  await sheet.getByLabel("One way").fill("400");
  await sheet.getByRole("button", { name: /^Extra charges/ }).click();
  const options = page.getByRole("dialog", { name: "Extra charges" });
  await options.getByRole("button", { name: /^Toll/ }).click();
  await sheet.getByLabel("Tolls").fill("7");
  await expect(sheet).toContainText("$407");
  await sheet.getByRole("button", { name: "Done" }).click();

  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$407");
  await expect(price).toContainText("One way · this quote");
  await expect(price.getByLabel("Per hour", { exact: true })).toContainText("Time2 hr 30 min");
  await expect(price.getByLabel("Per hour", { exact: true })).toContainText(/Per hour\$\d+\.\d\d/);
});

test("on a route with no past job, the owner adds miles and time", async ({ page }) => {
  await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=Islip");

  const price = page.getByRole("region", { name: "Price" });
  await expect(price.getByRole("button", { name: "Minimum, Set" })).toBeVisible();
  await page.screenshot(shot("10c-minimum-not-set"));
  const sheet = await openMinimum(page);
  await sheet.getByLabel("Miles").fill("20");
  await sheet.getByRole("group", { name: "Drive time" }).first().getByLabel("Hours").fill("1");
  await sheet.getByRole("button", { name: "Done" }).click();

  // An hour at $55.50 and 20 miles of fuel, rounded to $5: $60. The price stays the sheet's.
  await expect(price.getByRole("button", { name: /^Minimum/ })).toHaveAccessibleName("Minimum $60");
  await expect(price).toContainText("Sheet$135");
});

test("a route with Google Maps miles and time starts the rate from them", async ({ page }) => {
  await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  await page.goto("/?f=Monroe&t=Greenpoint");
  await expect(page.getByRole("button", { name: /Add miles and time/ })).toHaveCount(0);
  const sheet = await openMinimum(page);
  await expect(sheet.getByLabel("Miles").first()).toHaveValue("92");
  // 100 minutes, as hours and minutes.
  const time = sheet.getByRole("group", { name: "Drive time" }).first();
  await expect(time.getByLabel("Hours")).toHaveValue("1");
  await expect(time.getByLabel("Minutes")).toHaveValue("40");
  // The first Tolls field is the extra, in With the passenger; the second is the empty return leg's.
  await expect(sheet.getByLabel("Tolls").first()).toHaveValue("14.79");
});

test("signed out, there is no minimum on the quote", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
  await expect(page.getByText("Minimum")).toHaveCount(0);
});

test("the owner logs the job when it's done, paid today, and it reaches the ledger", async ({ page }) => {
  const ledger = ownerLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=JFK");

  await quoteMinimum(page);
  await more(page, "Log job");
  const sheet = page.getByRole("dialog", { name: "Log job" });
  await expect(sheet.getByLabel("Fare")).toHaveValue("90");
  await expect(sheet.getByRole("switch", { name: "Paid today" })).toBeChecked();
  await page.screenshot(shot("11-log-job"));
  await sheet.getByRole("button", { name: "Log", exact: true }).click();

  await expect(page.getByRole("status").filter({ hasText: "Job logged" })).toBeVisible();
  await expect.poll(() => ledger.writes.map(write => write.table)).toEqual(["fl2_jobs", "fl2_payments"]);
  const [job, payment] = ledger.writes.map(write => write.row as Record<string, unknown>);
  expect(job).toMatchObject({ pickup: "Borough Park", destination: "JFK", status: "completed", fare: 90, source: "manual", review_state: "unverified" });
  expect(payment).toMatchObject({ job_id: job?.id, amount: 90, source: "manual", source_key: String(job?.id) + ":paid" });
});

test("with no signal the job waits on the phone and sends when signal returns", async ({ page, context }) => {
  const ledger = ownerLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");

  ledger.offline = true;
  await context.setOffline(true);
  await more(page, "Log job");
  await page.getByRole("dialog", { name: "Log job" }).getByRole("button", { name: "Log", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /1 job waiting to send/ })).toBeVisible();
  expect(ledger.writes).toEqual([]);

  ledger.offline = false;
  await context.setOffline(false);
  await expect.poll(() => ledger.writes.map(write => write.table)).toEqual(["fl2_jobs", "fl2_payments"]);
  await expect(page.getByRole("status").filter({ hasText: /waiting to send/ })).toHaveCount(0);
});

test("a route the sheet doesn't list still gets the owner's rate", async ({ page }) => {
  await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=Scranton%20PA");

  await page.getByRole("button", { name: "Add miles and time" }).click();
  const sheet = page.getByRole("dialog", { name: "Minimum" });
  await sheet.getByLabel("Miles").first().fill("120");
  await sheet.getByRole("group", { name: "Drive time" }).first().getByLabel("Hours").fill("2");
  await sheet.getByRole("group", { name: "Drive time" }).first().getByLabel("Minutes").fill("30");
  await sheet.getByRole("button", { name: "Done" }).click();

  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText(/\$\d/);
  await expect(price).toContainText("One way · minimum");
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: "Log job" })).toBeVisible();
});

test("Today shows take-home for the day and the week, with what's estimated marked", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  const ledger = ownerLedger();
  ledger.tables.fl2_payments = [{ id: "p1", job_id: "j1", received_on: "2026-11-26", amount: 60 }];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await page.goto("/");

  await page.getByRole("navigation", { name: "Sections" }).getByRole("tab", { name: "Dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  const card = page.getByRole("region", { name: "Take-home" });
  // $85 in fares; no rental period yet, so no car cost; gas from Aximote's estimate (none recorded here).
  await expect(card).toContainText("Estimated take-home");
  await expect(card).toContainText("$85");
  await expect(card).toContainText("No rental period");
  await expect(page.getByText("Borough Park → JFK").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "To collect" })).toBeVisible();
  await page.screenshot(shot("12-today-day"));

  await period(page, "Week");
  await expect(page.getByText(/This week, Nov 21 – 27/)).toBeVisible();
  await page.screenshot(shot("13-today-week"));
});

test("signed out, Today isn't there", async ({ mocked: page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "FareLookup", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
});

test("the owner logs a toll from Today and it counts at once", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  const ledger = ownerLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await page.goto("/dashboard");

  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: "Toll" }).click();
  const sheet = page.getByRole("dialog", { name: "Toll" });
  await sheet.getByLabel("Amount").fill("6.94");
  await sheet.getByRole("switch", { name: "Borough Park → JFK" }).check();
  await sheet.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => ledger.writes.map(write => write.table)).toEqual(["fl2_expenses"]);
  expect(ledger.writes[0]?.row).toMatchObject({ category: "toll", amount: 6.94, job_id: "j1", job_ids: ["j1"], business_date: "2026-11-26", source: "manual" });
});

test("new drives from Aximote save on their own, then match to the job they ended before and fill in its working time", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  const ledger = ownerLedger();
  Object.assign(ledger.tables.fl2_jobs?.[0] as object, { created_at: "2026-11-26T14:01:00Z" });
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await ownerAximote(page, route => route.fulfill({ json: { trips: [
    { source_key: "api:v1:a", started_at: "2026-11-26T13:00:00Z", ended_at: "2026-11-26T13:15:00Z", distance_mi: 3, duration_minutes: 15, fuel_gallons: 0.2, origin: "Brooklyn", destination: "Brooklyn" },
    { source_key: "api:v1:b", started_at: "2026-11-26T13:20:00Z", ended_at: "2026-11-26T14:00:00Z", distance_mi: 18, duration_minutes: 40, fuel_gallons: 1.4, origin: "Brooklyn", destination: "Jamaica" },
    { source_key: "api:v1:c", started_at: "2026-11-26T17:00:00Z", ended_at: "2026-11-26T17:30:00Z", distance_mi: 12, duration_minutes: 30, fuel_gallons: 1, origin: "Jamaica", destination: "Brooklyn" },
  ] } }));
  await page.goto("/dashboard");

  // Opening the app saves the day's new drives, unclassified and with no job, before anything is matched.
  await expect.poll(() => ledger.writes.map(write => write.table)).toEqual(["fl2_segments"]);
  const synced = ledger.writes[0]?.row as Record<string, unknown>[];
  expect(synced.map(row => [row.source_key, row.job_id, row.category, row.reported_fuel_cost])).toEqual([
    ["api:v1:a", null, "unclassified", 0.7], ["api:v1:b", null, "unclassified", 4.9], ["api:v1:c", null, "unclassified", 3.5],
  ]);

  // Today has a row for the drives that wait. It opens the day: the job, and the drives still to match where they happened.
  await expect(page.getByRole("button", { name: "Match drives, 3" })).toBeVisible();
  await page.screenshot(review("14a-today-drives-to-match"));
  await page.getByRole("button", { name: "Match drives, 3" }).click();
  const day = page.getByRole("dialog", { name: "Thu, Nov 26" });
  await expect(day.getByRole("button", { name: /^Match the/ })).toHaveCount(3);
  await expect(day.getByRole("button", { name: "Match 3 drives" })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot(shot("14-drives"));
  await page.screenshot(review("14b-drives-to-match"));

  // All of them, one at a time, with the job each ended before already picked: the pickup, then the passenger.
  await day.getByRole("button", { name: "Match 3 drives" }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await expect(match).toContainText("1 of 3");
  await expect(match).toContainText("Borough Park → JFK");
  await expect(match).toContainText("Drive to pickup");
  await match.getByRole("button", { name: "Confirm" }).click();
  await expect(match).toContainText("2 of 3");
  await expect(match).toContainText("With passenger");
  await match.getByRole("button", { name: "Confirm" }).click();

  await expect.poll(() => ledger.writes.map(write => write.table)).toEqual(["fl2_segments", "fl2_segments", "fl2_save_actuals", "fl2_segments", "fl2_save_actuals"]);
  expect([ledger.writes[1]?.row, ledger.writes[3]?.row]).toEqual([{ category: "pickup", job_id: "j1" }, { category: "passenger", job_id: "j1" }]);
  // The job's own drive (45 min) and the two new ones (15 + 40) make its working time.
  expect(ledger.writes[4]?.row).toMatchObject({ p_job: "j1", p_fare: 85, p_driving: 100, p_waiting: 0, p_paid_on: null, p_expected_status: "completed" });
  // The drive after the job has no guess, so it asks for a choice; closing leaves it to match.
  await expect(match).toContainText("3 of 3");
  await expect(match.getByRole("button", { name: "Choose" })).toBeVisible();
  await match.getByRole("button", { name: "Close" }).click();
  await day.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Match drives, 1" })).toBeVisible();

  // Opening the app again saves nothing twice.
  await page.reload();
  await expect(page.getByRole("button", { name: "Match drives, 1" })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(ledger.writes.filter(write => write.table === "fl2_segments" && write.method === "POST")).toHaveLength(1);
  expect((ledger.tables.fl2_segments ?? []).filter(row => String((row as { source_key?: string }).source_key).startsWith("api:"))).toHaveLength(3);
});

test("Settings: rates change your rate, and a rental period saves its last day as the day after", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  const ledger = ownerLedger();
  ledger.tables.calc_configs = [{ config: { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6 }, updated_at: "2026-11-20T10:00:00Z" }];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/settings");
  await page.screenshot(shot("15-settings"));
  await page.getByRole("button", { name: "My costs" }).click();

  await expect(page.getByRole("button", { name: /Rates.*\$55\.50 an hour/ })).toBeVisible();
  await page.screenshot(shot("15b-settings-costs"));
  await page.getByRole("button", { name: /^Rates/ }).click();
  const rates = page.getByRole("dialog", { name: "Rates" });
  await rates.getByLabel("Earnings an hour").fill("45");
  await rates.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: /Rates.*\$60\.50 an hour/ })).toBeVisible();
  expect(ledger.writes.find(write => write.table === "calc_configs")?.row).toMatchObject({ config: expect.objectContaining({ earningsTarget: 45 }) });

  await page.getByRole("button", { name: "Add rental period" }).click();
  const rental = page.getByRole("dialog", { name: "New rental period" });
  await rental.getByLabel("First day").fill("2026-11-23");
  await rental.getByLabel("Last day").fill("2026-12-20");
  await rental.getByLabel("Vehicle").fill("Suburban LT");
  await rental.getByLabel("Total rental cost").fill("2500");
  await rental.getByRole("switch", { name: "I pay this back" }).check();
  await rental.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => ledger.writes.find(write => write.table === "fl2_rentals")?.row).toMatchObject({
    starts_on: "2026-11-23", ends_before: "2026-12-21", vehicle_name: "Suburban LT", fixed_cost: 2500, planned_hours: 160, repayment_required: true,
  });
});

test("Settings: car recovery by the day takes the day's share off Today, and the quote leaves the car out", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  const ledger = ownerLedger();
  ledger.tables.calc_configs = [{ config: { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6 }, updated_at: "2026-11-20T10:00:00Z" }];
  ledger.tables.fl2_rentals = [{ id: "r1", starts_on: "2026-11-23", ends_before: "2026-12-21", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: "Test car", repayment_required: true }];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await page.goto("/settings");
  await page.getByRole("button", { name: "My costs" }).click();

  await page.getByRole("button", { name: /^Rates/ }).click();
  const rates = page.getByRole("dialog", { name: "Rates" });
  await expect(rates.getByRole("button", { name: "Car recovery, By working hour" })).toBeVisible();
  await expect(rates).toContainText("$15.63 an hour");
  await choose(rates, "Car recovery", "By the day");
  await expect(rates).toContainText("$89.29 a day");
  await rates.getByRole("button", { name: "Done" }).click();
  await expect(rates).toBeHidden();
  expect(ledger.writes.find(write => write.table === "calc_configs")?.row).toMatchObject({ config: expect.objectContaining({ carRecovery: "day" }) });
  await expect(page.getByRole("button", { name: /^Test car/ })).toContainText("$89.29 a day");
  await page.getByRole("dialog", { name: "My costs" }).getByRole("button", { name: "Back" }).click();

  // Today: the day's share of the car, whatever hours were worked.
  await page.getByRole("navigation", { name: "Sections" }).getByRole("tab", { name: "Dashboard" }).click();
  await expect(page.getByRole("region", { name: "Take-home" })).toContainText("Car−$89.29");
  await page.goto("/dashboard?v=rental");
  await expect(page.getByRole("button", { name: /^Test car, car so far \$357\.14 of \$2,500/ })).toBeVisible();

  // The quote: the car is paid by the day, so a trip's take-home leaves it out.
  await page.goto("/?f=Borough%20Park&t=JFK");
  await quoteMinimum(page);
  await typePrice(page, "120");
  const costs = page.getByRole("region", { name: "Price" }).getByRole("group", { name: "Take-home" });
  await expect(costs).toContainText(/Gas−\$\d/);
  await expect(costs).not.toContainText("Car");
});

test("the owner quotes by the hour: job time at the hourly rate, with gas for the usual miles an hour", async ({ page }) => {
  const ledger = ownerLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
  const sheet = await openMinimum(page);
  await choose(sheet, "Pricing", "By the hour");
  // $55.50 an hour plus 20 miles of gas at $0.278: $61.06 an hour.
  await sheet.getByLabel("Miles an hour").fill("20");
  await expect(sheet).toContainText("$61.06");
  // The last job on the route took 1 hr 30 min; 2 hours replaces both.
  const jobTime = sheet.getByRole("group", { name: "Job time" });
  await expect(jobTime.getByLabel("Minutes")).toHaveValue("30");
  await jobTime.getByLabel("Hours").fill("2");
  await jobTime.getByLabel("Minutes").fill("0");
  await page.screenshot(shot("13-owner-hourly"));
  await sheet.getByRole("button", { name: "Use as price" }).click();
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$122.12");
  await expect(price).toContainText("By the hour");
  await expect.poll(() => ledger.writes.find(write => write.table === "calc_configs")?.row).toMatchObject({ config: expect.objectContaining({ hourlyMiles: 20 }) });
});

test("an alias added in Places finds the place, and a removed one stops", async ({ page }) => {
  await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Places" }).click();
  const list = page.getByRole("dialog", { name: "Places" });
  await page.screenshot(shot("32-places"));
  await list.getByRole("searchbox", { name: "Search areas" }).fill("kennedy");
  await list.getByRole("button", { name: /^JFK/ }).click();
  const place = page.getByRole("dialog", { name: "JFK" });
  await expect(place.getByRole("button", { name: "Kennedy Airport" })).toBeVisible();

  await place.getByRole("button", { name: "Add alias" }).click();
  const added = page.getByRole("dialog", { name: "New alias" });
  await added.getByLabel("Alias").fill("Idlewild");
  await added.getByRole("button", { name: "Done" }).click();
  await expect(added).toBeHidden();
  await expect(place.getByRole("button", { name: "Idlewild" })).toBeVisible();

  await place.getByRole("button", { name: "Kennedy Airport" }).click();
  await page.getByRole("dialog", { name: "Alias", exact: true }).getByRole("button", { name: "Delete alias" }).click();
  await expect(place.getByRole("button", { name: "Kennedy Airport" })).toHaveCount(0);

  // Straight to the quote screen, as the tab bar does.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("tab", { name: "Quote" }).click();
  await page.getByRole("button", { name: /Pickup/ }).click();
  await page.getByRole("dialog", { name: "Pickup" }).getByRole("button", { name: "Borough Park" }).click();
  const dropoff = page.getByRole("dialog", { name: "Drop-off" });
  const search = dropoff.getByRole("searchbox");
  await search.fill("Idlewild");
  await expect(dropoff.getByRole("button", { name: /JFK/ })).toBeVisible();
  await search.fill("Kennedy Airport");
  await expect(dropoff.getByRole("button", { name: /JFK/ })).toHaveCount(0);
});


test("the mini van line takes the name set in Settings, on the quote and the shared fare", async ({ page }) => {
  const ledger = ownerLedger();
  (ledger.tables.calc_configs?.[0] as { config: Record<string, unknown> }).config.minivanDefault = true;
  const saved = await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  const shared = await captureShareSheet(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Pricing" }).click();
  await expect(page.getByRole("button", { name: /^Mini van line\s*Minivan \/ SUV \(8 passenger\)/ })).toBeVisible();
  await page.getByRole("button", { name: /^Mini van line/ }).click();
  const sheet = page.getByRole("dialog", { name: "Mini van line" });
  await sheet.getByLabel("Mini van line").fill("Suburban (7 passenger)");
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => ledger.writes.find(write => write.table === "calc_configs")?.row).toMatchObject({ config: expect.objectContaining({ minivanLabel: "Suburban (7 passenger)" }) });
  await expect(page.getByRole("button", { name: /^Mini van line\s*Suburban \(7 passenger\)/ })).toBeVisible();
  await page.screenshot(shot("31-minivan-line-setting"));

  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("Suburban (7 passenger)$10");
  await expect(price).not.toContainText("Minivan / SUV");
  await page.screenshot(shot("31b-minivan-line-on-quote"));
  await page.getByRole("button", { name: "Share" }).click();
  await expect.poll(shared).toHaveLength(1);
  const [share] = await shared();
  expect(share?.text).toBe("$95\nSuburban (7 passenger)");
  const code = /\/s\/v([a-f0-9]{32})$/.exec(share?.url ?? "")?.[1] ?? "";
  await expect.poll(() => (saved.get(code) as { lines?: unknown } | undefined)?.lines).toEqual([{ label: "Base fare", amount: 85 }, { label: "Suburban (7 passenger)", amount: 10 }]);
});

test("a shared fare opens on its own, with no tab bar, for the signed-in driver too", async ({ page }) => {
  const saved = await mockDatabase(page, new Map(), ownerLedger());
  await signInAsOwner(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  const code = "0123456789abcdef0123456789abcdef";
  saved.set(code, { from: "Borough Park", to: "JFK", round: false, amount: "$85" });
  await page.goto("/?view=shared&code=" + code);
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
  await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
  await page.getByRole("button", { name: "Get your own quote" }).click();
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
});

test("the owner sets the formula's rates in Settings > Pricing, and they're kept for every quote", async ({ page }) => {
  const ledger = ownerLedger();
  ledger.tables.fl2_pricing = [];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Pricing" }).click();
  const pricing = page.getByRole("dialog", { name: "Pricing" });
  await expect(pricing.getByRole("button", { name: /^Rates/ })).toContainText("$4.63/mi");
  await page.screenshot(shot("33-pricing"));
  await pricing.getByRole("button", { name: /^Rates/ }).click();
  const rates = page.getByRole("dialog", { name: "Rates" });
  await rates.getByRole("textbox", { name: "Per mile" }).first().fill("5");
  await rates.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => ledger.writes.find(write => write.table === "fl2_pricing")?.row).toMatchObject({ id: 1, config: expect.objectContaining({ cityPerMile: 5, cityPerMinute: 0.42 }) });
  await expect(rates).toBeHidden();
  await expect(pricing).not.toContainText("Couldn’t save");
  await expect(pricing.getByRole("button", { name: /^Rates/ })).toContainText("$5/mi");
});

test("the owner sets a Borough Park area's rates, and the other areas' stay", async ({ page }) => {
  const ledger = ownerLedger();
  ledger.tables.fl2_pricing = [];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Pricing" }).click();
  const pricing = page.getByRole("dialog", { name: "Pricing" });
  await pricing.getByRole("button", { name: /^Manhattan, north\s*\$45 \+ \$3\.50\/mi/ }).click();
  const area = page.getByRole("dialog", { name: "Manhattan, north" });
  await page.screenshot(shot("33a-pricing-area"));
  await expect(area.getByRole("textbox", { name: "Return, less" })).toHaveValue("10");
  await area.getByRole("textbox", { name: "Base" }).fill("48");
  await area.getByRole("button", { name: "Done" }).click();
  await expect.poll(() => ledger.writes.find(write => write.table === "fl2_pricing")?.row).toMatchObject({ id: 1, config: expect.objectContaining({
    areas: { brooklyn: { base: 25, perMile: 2.5, returnLess: 0 }, queens: { base: 50, perMile: 2, returnLess: 0 }, manhattan: { base: 48, perMile: 3.5, returnLess: 10 }, newJersey: { base: 85, perMile: 2.25, returnLess: 20 } },
  }) });
  await expect(area).toBeHidden();
  await expect(pricing.getByRole("button", { name: /^Manhattan, north/ })).toContainText("$48 + $3.50/mi");
});

test("a Pricing save the database refuses says so in the sheet being saved, and the sheet stays open", async ({ page }) => {
  const ledger = ownerLedger();
  ledger.tables.fl2_pricing = [];
  await mockDatabase(page, new Map(), ledger);
  await page.route("**/rest/v1/fl2_pricing*", route => route.request().method() === "POST"
    ? route.fulfill({ status: 403, json: { code: "42501", message: "permission denied for table fl2_pricing" } })
    : route.fallback());
  await signInAsOwner(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Pricing" }).click();
  await page.getByRole("dialog", { name: "Pricing" }).getByRole("button", { name: /^Rates/ }).click();
  const rates = page.getByRole("dialog", { name: "Rates" });
  await rates.getByRole("textbox", { name: "Per mile" }).first().fill("5");
  await rates.getByRole("button", { name: "Done" }).click();
  await expect(rates.getByRole("alert")).toContainText("Couldn’t save pricing");
});

test("the rental period's gas receipts and tolls each open item by item, tolls by day or by toll", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-28T18:00:00Z"));
  const ledger = ownerLedger();
  ledger.tables.fl2_rentals = [{ id: "r1", starts_on: "2026-11-23", ends_before: "2026-12-21", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: "Test car", repayment_required: true }];
  ledger.tables.fl2_fuel_purchases = [
    { id: "g1", business_date: "2026-11-24", purchased_at: "2026-11-24T15:00:00Z", amount: 60, gallons: 18.756, source_key: null },
    { id: "g2", business_date: "2026-11-27", purchased_at: "2026-11-27T21:00:00Z", amount: 50, gallons: 15.728, source_key: null },
  ];
  const toll = (id: string, date: string, amount: number, notes: string) =>
    ({ id, job_id: "j1", job_ids: [], business_date: date, category: "toll", amount, review_state: "confirmed", source: "ezpass", notes, source_key: "ezpass:" + id });
  ledger.tables.fl2_expenses = [
    toll("t1", "2026-11-26", 7.46, "E-ZPass CSV, MTAB&T BWB, 09:11:09 PM New York time"),
    toll("t2", "2026-11-26", 14.79, "E-ZPass CSV, PANYNJ GWU, 09:03:29 PM New York time"),
    toll("t3", "2026-11-27", 7.46, "Bronx-Whitestone Bridge 9:13:29 PM, posted Dec 2"),
    { id: "t4", job_id: null, job_ids: [], business_date: "2026-11-25", category: "toll", amount: 0, review_state: "confirmed", source: "manual_day_toll", notes: "none", source_key: "day:t4" },
  ];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await page.goto("/dashboard?v=rental");

  await page.getByRole("button", { name: /^Gas receipts/ }).click();
  const gas = page.getByRole("dialog", { name: "Gas receipts" });
  await expect(gas).toBeVisible();
  await expect(gas).toContainText("15.728 gal · $3.179/gal");
  await expect(gas).toContainText("Total$110");
  await expect(gas).toContainText("Gallons34.48");
  await page.screenshot(review("26a-gas-receipts"));
  await gas.getByRole("button", { name: "Close" }).click();

  const row = page.getByRole("button", { name: /^Tolls/ });
  await expect(row).toContainText("3 crossings");
  await expect(row).toContainText("$29.71");
  await row.click();
  const tolls = page.getByRole("dialog", { name: "Tolls" });
  await expect(tolls).toBeVisible();
  await expect(tolls).toContainText("Thu, Nov 26 · $22.25");
  await expect(tolls).toContainText("George Washington");
  await page.screenshot(review("26b-tolls-by-day"));
  await tolls.getByRole("button", { name: "Group by, Day" }).click();
  await expect(page.getByRole("menuitemradio", { name: "Toll" })).toBeVisible();
  await page.screenshot(review("26d-tolls-group-by-menu"));
  await page.getByRole("menuitemradio", { name: "Toll" }).click();
  await expect(tolls.getByRole("button", { name: "Group by, Toll" })).toBeVisible();
  await expect(tolls).toContainText("Bronx-Whitestone · $14.92");
  await expect(tolls).toContainText("George Washington · $14.79");
  await page.screenshot(review("26c-tolls-by-toll"));
});
