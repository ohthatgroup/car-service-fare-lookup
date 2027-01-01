import type { Locator, Page } from "@playwright/test";
import fixture from "../fixtures/ledger.json";
import { captureShareSheet, choose, DRIVER_ID, emptyLedger, expect, gpxTrack, mockDatabase, more, ownerAximote, period, OWNER_ID, signInAs, signInAsOwner, test, typePrice, type Ledger } from "./fixtures";

/**
 * Every screen at iPhone size, light and dark, for the design review. Saved under test-results/screens/review
 * and uploaded by CI. All data here is made up.
 */

const settings = {
  monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6, dailyHours: 8, weeklyHours: 45,
  operatingZones: ["Williamsburg"], allFareSheetZones: true, ownPlaces: [{ id: "h", name: "Home", address: "1300 50th St, Brooklyn, NY 11219", start: true }], aliases: { Boro: "Borough Park" }, vehicle: { name: "Suburban LT" },
};

function ledger(extra: Record<string, unknown> = {}): Ledger {
  return {
    tables: {
      calc_configs: [{ config: { ...settings, ...extra }, updated_at: "2026-11-20T10:00:00Z" }],
      calc_trips: [],
      fl2_rentals: structuredClone(fixture.rentals),
      fl2_jobs: structuredClone(fixture.jobs),
      fl2_segments: structuredClone(fixture.segments),
      fl2_expenses: structuredClone(fixture.expenses),
      fl2_fuel_purchases: structuredClone(fixture.purchases),
      fl2_fuel_allocations: structuredClone(fixture.allocations),
      fl2_payments: structuredClone(fixture.payments),
    },
    writes: [],
  };
}

for (const theme of ["light", "dark"] as const) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme, glass: true });
    // CI draws the glass in software, which makes this walk slower than the behaviour tests.
    test.describe.configure({ timeout: 90_000 });
    const snap = async (page: Page, name: string, fullPage = false) => {
      await page.waitForTimeout(500);
      // Small JPEGs at CSS pixels, so CI can print them into its log for review (artifact downloads aren't reachable everywhere).
      await page.screenshot({ path: `test-results/screens/review/${theme}-${name}.jpg`, fullPage, type: "jpeg", quality: 80, scale: "css" });
    };
    const owner = async (page: Page, extra: Record<string, unknown> = {}, edit?: (data: Ledger) => void) => {
      await page.clock.setFixedTime(new Date("2026-11-24T18:00:00Z"));
      const data = ledger(extra);
      edit?.(data);
      await mockDatabase(page, new Map(), data);
      await signInAsOwner(page);
      await page.route("**/www.hebcal.com/**", route => route.abort());
      // Aximote's day: the drives already saved from it, and one new one.
      await ownerAximote(page, route => route.fulfill({ json: { trips: [
        { source_key: "api:v1:1", started_at: "2026-11-24T13:05:00Z", ended_at: "2026-11-24T13:50:00Z", distance_mi: 18.4, duration_minutes: 45, fuel_gallons: 1.4, origin: "Borough Park", destination: "JFK" },
        { source_key: "api:2", started_at: "2026-11-24T14:00:00Z", ended_at: "2026-11-24T14:20:00Z", distance_mi: 5, duration_minutes: 20, fuel_gallons: 0.4, origin: "JFK", destination: "JFK" },
        { source_key: "api:v1:7", started_at: "2026-11-24T20:00:00Z", ended_at: "2026-11-24T20:12:00Z", distance_mi: 4, duration_minutes: 12, fuel_gallons: 0.3, origin: null, destination: null },
        { source_key: "api:v1:x", started_at: "2026-11-24T19:00:00Z", ended_at: "2026-11-24T19:25:00Z", distance_mi: 6.2, duration_minutes: 25, fuel_gallons: 0.5, origin: "Williamsburg", destination: "Borough Park" },
      ] } }));
    };

    test("another driver's own account", async ({ page }) => {
      // Signed out: the invite in About these prices.
      await mockDatabase(page);
      await page.goto("/");
      await page.getByRole("button", { name: "About these prices" }).click();
      await expect(page.getByRole("region", { name: "Your own account" })).toBeVisible();
      await snap(page, "40-signed-out-account-card");
    });

    test("another driver signed in", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-11-24T18:00:00Z"));
      await mockDatabase(page, new Map(), emptyLedger());
      await signInAs(page, DRIVER_ID, "other.driver@example.com");
      await page.route("**/www.hebcal.com/**", route => route.abort());
      await page.route("**/api/aximote**", route => route.fulfill({ json: { connected: false } }));
      await page.goto("/dashboard");
      await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
      await snap(page, "41-driver-today");
      await page.getByRole("tab", { name: "Settings" }).click();
      await snap(page, "42-driver-settings", true);
      await page.getByRole("button", { name: "Connections" }).click();
      await expect(page.getByRole("button", { name: /^Aximote/ })).toContainText("Connect");
      await page.getByRole("button", { name: /^Aximote/ }).click();
      await expect(page.getByRole("dialog", { name: "Aximote" })).toBeVisible();
      await snap(page, "43-driver-connect-aximote");
      await page.getByRole("dialog", { name: "Aximote" }).getByRole("button", { name: "Cancel" }).click();
      await page.getByRole("dialog", { name: "Connections" }).getByRole("button", { name: "Back" }).click();
      await page.getByRole("tab", { name: "Quote" }).click();
      await page.goto("/?f=Borough%20Park&t=JFK");
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
      await snap(page, "44-driver-quote");
    });

    test("public screens", async ({ mocked: page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "FareLookup", level: 1 })).toBeVisible();
      await snap(page, "01-quote-empty");
      await page.getByRole("button", { name: /Pickup/ }).click();
      await expect(page.getByRole("dialog", { name: "Pickup" })).toBeVisible();
      await snap(page, "02-pickup");
      await page.getByRole("dialog", { name: "Pickup" }).getByRole("button", { name: "Borough Park" }).click();
      await expect(page.getByRole("dialog", { name: "Drop-off" })).toBeVisible();
      await snap(page, "03-dropoff");
      await page.getByRole("dialog", { name: "Drop-off" }).getByRole("button", { name: /JFK/ }).click();
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
      await snap(page, "04-price");
      await snap(page, "04-price-full", true);
      await page.goto("/?f=Monroe&t=Greenpoint");
      await expect(page.getByRole("region", { name: "Price" })).toContainText("Calculated · One way");
      await snap(page, "04c-formula-price");
      // With the maps answering: the calculated price, then a typed one (test data).
      await page.route("**/functions/v1/directions", route => (route.request().postDataJSON() as { from: string }).from.startsWith("1300")
        ? route.fulfill({ json: { miles: 56, minutes: 85, tolls: 22.25 } }) : route.fallback());
      await page.goto("/?f=" + encodeURIComponent("1300 50th St, Brooklyn, NY") + "&t=" + encodeURIComponent("27 Main St, Monsey, NY"));
      await expect(page.getByRole("region", { name: "Price" })).toContainText("Calculated · One way");
      await snap(page, "04d-calculated-price");
      await typePrice(page, "200");
      await snap(page, "04e-typed-price");
      await page.goto("/?f=Borough%20Park&t=JFK");
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
      await page.getByRole("switch", { name: "Return" }).check();
      await snap(page, "05-price-options");
      await page.getByRole("button", { name: "Add Minivan / SUV (8 passenger)" }).click();
      await snap(page, "05b-van-line");
      await page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Price .*change it$/ }).click();
      await page.getByRole("textbox", { name: "Price" }).fill("140");
      await snap(page, "06-typing-price");
      await page.getByRole("textbox", { name: "Price" }).press("Enter");
      await page.getByRole("button", { name: /^Late night/ }).click();
      await expect(page.getByRole("dialog", { name: "Late night" })).toBeVisible();
      await snap(page, "06b-late-night");

      await page.goto("/");
      await page.getByRole("button", { name: "About these prices" }).click();
      await expect(page.getByRole("dialog", { name: "About these prices" })).toBeVisible();
      await snap(page, "08-about");

      await page.goto("/?f=Borough%20Park&t=Nowhere");
      await expect(page.getByText("No price")).toBeVisible();
      await snap(page, "09-not-listed");

      await page.goto("/?gf=Borough%20Park&gr=34%2C%2035%2C%20Flatbush%20av.&gc=S%2FT");
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$35");
      await snap(page, "11-zone");
    });

    test("shared fare", async ({ page }) => {
      const saved = await mockDatabase(page);
      const code = "0123456789abcdef0123456789abcdef";
      saved.set(code, { from: "Borough Park", to: "JFK", round: true, amount: "$145", lines: [{ label: "Base fare", amount: 130 }, { label: "Mini van", amount: 15 }], vehicle: { name: "Suburban LT", photo: null }, basis: { source: "sheet" } });
      await page.goto("/?view=shared&code=" + code);
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$145");
      await expect(page.getByRole("heading", { name: "FareLookup", level: 1 })).toBeVisible();
      await snap(page, "12-shared");
      // This fare's own breakdown: a sheet price.
      await page.getByRole("button", { name: "Price breakdown" }).click();
      const sheet = page.getByRole("dialog", { name: "Breakdown" });
      await expect(sheet).toContainText("Price sheet");
      // An older link's "Mini van" shows under today's name.
      await expect(sheet).toContainText("Minivan / SUV (8 passenger)");
      await snap(page, "12b-shared-breakdown-sheet");

      // A formula price, part by part (test data).
      const formula = "fedcba9876543210fedcba9876543210";
      saved.set(formula, { from: "Monroe", to: "Greenpoint", round: true, amount: "$460", lines: [{ label: "Base fare", amount: 435 }, { label: "Mini van", amount: 25 }], basis: { source: "formula", oneWay: 290, miles: 92, minutes: 100, tolls: 14.79 } });
      await page.goto("/?view=shared&code=" + formula);
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$460");
      await page.getByRole("button", { name: "Price breakdown" }).click();
      const parts = page.getByRole("dialog", { name: "Breakdown" });
      await expect(parts).toContainText("92 mi × $2.35");
      await expect(parts).toContainText("$216.20");
      await expect(parts).toContainText("Round trip × 1.5");
      await expect(parts).toContainText("−$0.13");
      await snap(page, "12c-shared-breakdown-formula");

      // A fare shared without its source (an older link): found the other way round on the price list.
      const older = "00112233445566778899aabbccddeeff";
      saved.set(older, { from: "JFK", to: "Monsey", round: false, amount: "$165", lines: [], vehicle: { name: "Suburban LT", photo: null } });
      await page.goto("/?view=shared&code=" + older);
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$165");
      await page.getByRole("button", { name: "Price breakdown" }).click();
      const found = page.getByRole("dialog", { name: "Breakdown" });
      await expect(found).toContainText("Price sheet");
      await expect(found.getByText("One way")).toBeVisible();
      await snap(page, "12d-shared-breakdown-older-link");

      // An older link that didn't carry its add-ons: the $10 is what the price list adds for the larger vehicle.
      const unnamed = "0f1e2d3c4b5a69788796a5b4c3d2e1f0";
      saved.set(unnamed, { from: "Borough Park", to: "JFK", round: false, amount: "$95", lines: [], basis: { source: "sheet", price: 85 } });
      await page.goto("/?view=shared&code=" + unnamed);
      await expect(page.getByRole("region", { name: "Price" })).toContainText("$95");
      await page.getByRole("button", { name: "Price breakdown" }).click();
      const named = page.getByRole("dialog", { name: "Breakdown" });
      await expect(named).toContainText("Minivan / SUV (8 passenger)$10");
      await expect(named).not.toContainText("Add-ons");
      await snap(page, "12e-shared-breakdown-named-add-on");
    });

    test("owner adjusts the price", async ({ page }) => {
      await owner(page);
      // On your rate: a new price for the trip.
      await page.goto("/?f=Borough%20Park&t=JFK");
      await more(page, /^Your rate/);
      await typePrice(page, "120");
      await snap(page, "24b-adjust-rate-price");

      // On the fare sheet price: a new price and a toll, with the menu that saves it.
      await page.goto("/?f=Borough%20Park&t=JFK");
      await typePrice(page, "100");
      await page.getByRole("button", { name: /^Other charge/ }).click();
      const charges = page.getByRole("dialog", { name: "Other charges" });
      await charges.getByLabel("Charge 1 name").fill("Toll");
      await charges.getByLabel("Charge 1 amount").fill("7");
      await snap(page, "24-other-charges");
      await charges.getByRole("button", { name: "Done" }).click();
      await expect(charges).toBeHidden();
      await snap(page, "24c-adjust-sheet-price");
      await page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Save for/ }).click();
      await expect(page.getByRole("menuitemradio", { name: "Base price" })).toBeVisible();
      await snap(page, "24e-save-for");
      await page.keyboard.press("Escape");

      // A route the sheet doesn't list: the owner's rate is the only price.
      await page.goto("/?f=Borough%20Park&t=Scranton%20PA");
      await page.getByRole("button", { name: "Add miles and time" }).click();
      const rate = page.getByRole("dialog", { name: "Your rate" });
      await rate.getByLabel("Miles").first().fill("120");
      await rate.getByRole("group", { name: "Drive time" }).first().getByLabel("Minutes").fill("150");
      await rate.getByRole("button", { name: "Done" }).click();
      await expect(rate).toBeHidden();
      await more(page, "Adjust price");
      const sheet = page.getByRole("dialog", { name: "Adjust price" });
      await sheet.getByLabel("One way").fill("400");
      await sheet.getByRole("button", { name: "Done" }).click();
      await expect(sheet).toBeHidden();
      await snap(page, "24d-adjust-unlisted-price");
    });

    test("owner place aliases", async ({ page }) => {
      await owner(page);
      await page.goto("/settings");
      await page.getByRole("button", { name: "Places" }).click();
      const list = page.getByRole("dialog", { name: "Places" });
      await expect(list.getByRole("button", { name: /^Borough Park/ })).toBeVisible();
      await snap(page, "27-place-aliases");
      await list.getByRole("button", { name: /^Borough Park/ }).click();
      const place = page.getByRole("dialog", { name: "Borough Park" });
      await expect(place.getByRole("button", { name: "Boro", exact: true })).toBeVisible();
      await snap(page, "27b-place-aliases-place");
      await place.getByRole("button", { name: "Boro", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Alias", exact: true })).toBeVisible();
      await snap(page, "27c-alias-edit");

      // Search finds a place by any of its names, in the list and on the quote screen.
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await list.getByRole("searchbox", { name: "Search areas" }).fill("kennedy");
      await expect(list.getByRole("button", { name: /^JFK/ })).toBeVisible();
      await snap(page, "27d-search-by-alias");
      await page.goto("/");
      await page.getByRole("button", { name: /Pickup/ }).click();
      const pickup = page.getByRole("dialog", { name: "Pickup" });
      await pickup.getByRole("searchbox").fill("Boro");
      await expect(pickup.getByRole("button", { name: /Borough Park/ }).first()).toBeVisible();
      await snap(page, "27e-quote-finds-alias");
    });

    test("owner rate from Google Maps miles and time", async ({ page }) => {
      await owner(page);
      // No past job on the route: the rate starts from the miles and minutes stored with the price.
      await page.goto("/?f=Monroe&t=Greenpoint");
      await expect(page.getByRole("region", { name: "Price" })).toContainText("Take-home");
      await snap(page, "26-rate-from-maps");
      await more(page, "Edit miles and time");
      const rate = page.getByRole("dialog", { name: "Your rate" });
      await expect(rate.getByRole("group", { name: "Drive time" }).first().getByLabel("Minutes")).toHaveValue("40");
      await snap(page, "26b-rate-sheet-hours-minutes");

      await rate.getByRole("button", { name: "Done" }).click();
      await expect(rate).toBeHidden();
      await more(page, "Log job");
      const log = page.getByRole("dialog", { name: "Log job" });
      await expect(log.getByRole("group", { name: "Working time" })).toBeVisible();
      await snap(page, "26c-log-job-hours-minutes");
    });

    test("a drive with no gas figure", async ({ page }) => {
      await owner(page, {}, data => {
        data.tables.fl2_fuel_allocations = [];
        const [drive] = data.tables.fl2_segments ?? [];
        if (drive) (drive as { reported_fuel_cost: number | null }).reported_fuel_cost = null;
      });
      await page.goto("/dashboard");
      await period(page, "Rental period");
      await expect(page.getByRole("list", { name: "Estimated because" }).getByRole("button", { name: "No gas" })).toBeVisible();
      await snap(page, "32c-no-gas");
      await page.getByRole("button", { name: "No gas" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await snap(page, "32c-fix-gas");
    });

    test("car recovery by the day", async ({ page }) => {
      await owner(page, { carRecovery: "day" });
      await page.goto("/settings");
      await page.getByRole("button", { name: "My costs" }).click();
      await page.getByRole("button", { name: /^Rates/ }).click();
      await expect(page.getByRole("dialog", { name: "Rates" })).toBeVisible();
      await snap(page, "25-rates-by-day");

      await page.goto("/dashboard");
      await expect(page.getByRole("region", { name: "Take-home" })).toBeVisible();
      await snap(page, "25b-today-day-by-day");
      await period(page, "Week");
      await snap(page, "25c-today-week-by-day");
      await period(page, "Rental period");
      await page.getByRole("button", { name: /car so far/ }).evaluate(card => card.scrollIntoView({ block: "center" }));
      await snap(page, "25d-today-rental-by-day");

      await page.goto("/?f=Borough%20Park&t=JFK");
      await more(page, /^Your rate/);
      await typePrice(page, "120");
      await snap(page, "25f-quote-by-day");
    });

    test("car past its planned hours", async ({ page }) => {
      // Planned at 2 hours, so the made-up jobs run past the plan: the car's price spreads over the hours worked.
      await owner(page, {}, data => {
        for (const rental of data.tables.fl2_rentals as { id: string; planned_hours: number }[]) if (rental.id === "r1") rental.planned_hours = 2;
      });
      await page.goto("/dashboard");
      await period(page, "Rental period");
      const card = page.getByRole("button", { name: /recovered/ });
      await expect(card).toHaveAccessibleName(/recovered \$2,500 of \$2,500/);
      await card.evaluate(element => element.scrollIntoView({ block: "center" }));
      await snap(page, "32e-today-rental-past-plan");
    });

    test("car recovery by the day with no rental", async ({ page }) => {
      await owner(page, { carRecovery: "day" }, data => { data.tables.fl2_rentals = []; });
      await page.goto("/settings");
      await page.getByRole("button", { name: "My costs" }).click();
      await page.getByRole("button", { name: /^Rates/ }).click();
      const sheet = page.getByRole("dialog", { name: "Rates" });
      await expect(sheet.getByLabel("Monthly car cost")).toBeVisible();
      await expect(sheet.getByText("Car per day")).toHaveCount(0);
      await snap(page, "25g-rates-by-day-no-rental");
    });

    test("car recovery by working hour", async ({ page }) => {
      await owner(page);
      await page.goto("/settings");
      await page.getByRole("button", { name: "My costs" }).click();
      await page.getByRole("button", { name: /^Rates/ }).click();
      await expect(page.getByRole("dialog", { name: "Rates" })).toBeVisible();
      await snap(page, "26-rates-by-hour");
      await page.goto("/dashboard");
      await expect(page.getByRole("region", { name: "Take-home" })).toBeVisible();
      await period(page, "Week");
      await snap(page, "26c-today-week-by-hour");
    });

    test("owner quote", async ({ page }) => {
      await owner(page);
      // A saved price opens first, with the calculated price under it (test data).
      await page.route("**/functions/v1/directions", route => (route.request().postDataJSON() as { from: string }).from === "Monsey"
        ? route.fulfill({ json: { miles: 56, minutes: 85, tolls: 22.25 } }) : route.fallback());
      await page.route("**/rest/v1/fl2_route_prices**", route => route.fulfill({ json: [{ user_id: OWNER_ID, kind: "mine", from_key: "monsey", to_key: "albany colonie ny", one_way: 200, round_trip: null }, { user_id: OWNER_ID, kind: "mine", from_key: "monsey", to_key: "williamsburg", one_way: 180, round_trip: null }] }));
      await page.goto("/?f=Monsey&t=" + encodeURIComponent("Albany (Colonie NY)"));
      await expect(page.getByRole("region", { name: "Price" })).toContainText("My price$200");
      await snap(page, "20a-owner-my-price");
      await typePrice(page, "210");
      await page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Save for/ }).click();
      await snap(page, "20a2-owner-save-for");
      await page.keyboard.press("Escape");
      // All three: the calculated price in use, with the saved one and the sheet's under it.
      await page.goto("/?f=Monsey&t=Williamsburg");
      const three = page.getByRole("region", { name: "Price" });
      await expect(three).toContainText("My price$180");
      await snap(page, "20c-my-price-in-use", true);
      await three.getByRole("button", { name: /^Calculated/ }).click();
      await expect(three.getByRole("button", { name: /^(My price|Sheet)/ })).toHaveCount(2);
      await snap(page, "20d-calculated-in-use", true);
      await page.goto("/?f=Borough%20Park&t=JFK");
      await expect(page.getByRole("region", { name: "Price" })).toContainText("Take-home");
      await snap(page, "20-owner-price");
      await snap(page, "20-owner-price-full", true);
      await page.getByRole("button", { name: "More" }).click();
      await expect(page.getByRole("menu", { name: "More" })).toBeVisible();
      await snap(page, "20b-owner-more-menu");
      await page.getByRole("menuitem", { name: "Edit miles and time" }).click();
      await expect(page.getByRole("dialog", { name: "Your rate" })).toBeVisible();
      await snap(page, "21-rate-sheet");
      await choose(page.getByRole("dialog", { name: "Your rate" }), "Pricing", "By the hour");
      await snap(page, "21b-rate-hourly");

      await page.goto("/?f=Borough%20Park&t=JFK");
      await more(page, "Log job");
      await expect(page.getByRole("dialog", { name: "Log job" })).toBeVisible();
      await snap(page, "22-log-job");

      await page.goto("/?f=Borough%20Park&t=Scranton%20PA");
      await expect(page.getByRole("button", { name: "Add miles and time" })).toBeVisible();
      await snap(page, "23-own-rate-unlisted");
    });

    test("owner Your rate counts only the trip's own tolls", async ({ page }) => {
      await owner(page);
      // Test data shaped like Williamsburg to Monsey: one bridge going, more on the way back.
      await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 44.5, minutes: 75, tolls: 30.96, tolls_out: 7.46, tolls_back: 23.5 } }));
      await page.goto("/?f=Williamsburg&t=Monsey");
      await expect(page.getByRole("region", { name: "Price" })).toContainText("Base$59.14");
      await page.getByRole("button", { name: "More" }).click();
      await page.getByRole("menuitem", { name: "Edit miles and time" }).click();
      const rate = page.getByRole("dialog", { name: "Your rate" });
      await expect(rate.getByRole("textbox", { name: "Tolls", exact: true }).first()).toHaveValue("7.46");
      await snap(page, "21c-rate-trip-tolls");

      // The Tolls line's Both ways adds the drive back's tolls to the one-way price, and Return takes the choice away.
      await page.keyboard.press("Escape");
      await expect(rate).toBeHidden();
      const price = page.getByRole("region", { name: "Price" });
      const costs = price.getByRole("group", { name: "Take-home" });
      await expect(costs).toContainText("Tolls−$7.46");
      await snap(page, "21d-price-parts", true);
      await page.getByRole("button", { name: "Tolls, One way" }).click();
      await snap(page, "21e-tolls-drop-down");
      await page.getByRole("menuitemradio", { name: /^Both ways/ }).click();
      // The drive back's tolls are in the price and in what it costs.
      await expect(costs).toContainText("Tolls−$30.96");
      await snap(page, "21f-tolls-both-ways", true);
      await price.getByRole("button", { name: /^Per mile/ }).click();
      await price.getByRole("textbox", { name: "Per mile" }).fill("1.6");
      await expect(price.getByRole("button", { name: /^Calculated/ })).toBeVisible();
      await snap(page, "21g-typing-a-part");
      await price.getByRole("textbox", { name: "Per mile" }).press("Enter");
      // The narrowest iPhone, with a long trip's bigger figures: they keep their size on one row and scroll sideways, and the page doesn't.
      const size = page.viewportSize();
      await page.setViewportSize({ width: 320, height: 800 });
      await price.getByRole("button", { name: /^Miles/ }).click();
      await price.getByRole("textbox", { name: "Miles" }).fill("1467");
      await price.getByRole("textbox", { name: "Miles" }).press("Enter");
      await snap(page, "21h-narrow-long-trip", true);
      const figures = costs.locator("dl");
      const tops = await figures.locator("dd").evaluateAll(all => all.map(node => Math.round(node.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      expect(await figures.evaluate(row => row.scrollWidth - row.clientWidth)).toBeGreaterThan(0);
      await figures.evaluate(row => { row.scrollLeft = row.scrollWidth; });
      await expect(figures.locator("dd").last()).toBeInViewport({ ratio: 1 });
      // What each line comes to stays in view, and nothing makes the page itself scroll sideways.
      await expect(price.getByText("$2,347.20")).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      await snap(page, "21h2-narrow-scrolled");
      if (size) await page.setViewportSize(size);
      await page.getByRole("switch", { name: "Return" }).check();
      await expect(page.getByRole("button", { name: /^Tolls, / })).toBeHidden();
      await expect(price).toContainText("Return$");
      await snap(page, "21i-return-parts", true);
    });

    test("owner Today", async ({ page }) => {
      await owner(page);
      await page.goto("/dashboard");
      await expect(page.getByRole("region", { name: "Take-home" })).toBeVisible();
      // The new drive from Aximote saves on its own and waits to be matched.
      await expect(page.getByRole("button", { name: "Match drives, 1" })).toBeVisible();
      await snap(page, "30-today-day");
      await snap(page, "30-today-day-full", true);
      await page.getByRole("button", { name: /^Period/ }).click();
      await expect(page.getByRole("menuitemradio", { name: "Day" })).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("menuitemradio")).toHaveText(["Day", "Week", "Rental period", "All time"]);
      await snap(page, "30b-today-periods");
      await page.getByRole("menuitemradio", { name: "Week" }).click();
      await snap(page, "31-today-week");
      await period(page, "Rental period");
      // Drives to match keep their own row in every period, and each flag on the result opens its fix.
      const matchRow = page.getByRole("button", { name: /^Match drives, \d+$/ });
      await expect(matchRow).toBeVisible();
      await expect(page.getByRole("list", { name: "Estimated because" }).getByRole("button", { name: "Fare missing" })).toBeVisible();
      await snap(page, "32-today-rental");
      await snap(page, "32-today-rental-full", true);
      await page.getByRole("button", { name: "Fare missing" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await snap(page, "32b-fix-fare");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // Aximote's gas counts as known: no gas flag while every drive has a figure, and the receipts check it.
      await expect(page.getByRole("button", { name: /^Gas estimated|^No gas/ })).toHaveCount(0);
      await expect(page.getByText(/^Aximote \$/)).toBeVisible();
      await matchRow.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await snap(page, "32d-fix-drives");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // The rental card in the middle of the screen, clear of the tab bar.
      await page.getByRole("button", { name: /recovered/ }).evaluate(card => card.scrollIntoView({ block: "center" }));
      await snap(page, "32a-today-rental-card");

      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Add" }).click();
      await expect(page.getByRole("dialog", { name: "Add" })).toBeVisible();
      await snap(page, "33-add");
      await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: "Toll" }).click();
      await expect(page.getByRole("dialog", { name: "Toll" })).toBeVisible();
      await snap(page, "34-toll");

      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Add" }).click();
      await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /^Drives from Aximote/ }).click();
      await expect(page.getByRole("dialog", { name: "Tue, Nov 24" })).toBeVisible();
      await snap(page, "35-drives");
    });

    test("owner report", async ({ page }) => {
      await owner(page);
      // The week on screen: the report covers its days, Saturday to Friday.
      await page.goto("/dashboard?v=week");
      await expect(page.getByRole("region", { name: "Take-home" })).toBeVisible();
      await page.getByRole("button", { name: "Report" }).click();
      const sheet = page.getByRole("dialog", { name: "Report" });
      await expect(sheet.getByLabel("From")).toHaveValue("2026-11-21");
      await expect(sheet.getByLabel("To")).toHaveValue("2026-11-27");
      await expect(sheet.getByRole("button", { name: "Format, On screen" })).toBeVisible();
      await snap(page, "36-report");
      // On screen: the report in the app, everything for all customers.
      await sheet.getByRole("button", { name: "Show", exact: true }).click();
      const shown = page.getByRole("dialog", { name: "Nov 21 – 27, 2026" });
      await expect(shown.getByRole("region", { name: "Totals" })).toContainText("Take-home");
      await snap(page, "36e-report-on-screen");
      await shown.getByRole("button", { name: "Done" }).click();
      await choose(sheet, "Format", "PDF");
      const save = async (name: string) => {
        const download = page.waitForEvent("download");
        await sheet.getByRole("button", { name: "Export" }).click();
        const file = await download;
        expect(file.suggestedFilename()).toBe(name);
        const path = await file.path();
        await expect(sheet).toBeHidden();
        return path;
      };
      const { readFileSync } = await import("node:fs");
      const pdf = readFileSync(await save("farelookup-2026-11-21-to-2026-11-27.pdf"));
      expect(pdf.subarray(0, 8).toString("latin1")).toBe("%PDF-1.7");
      expect(pdf.length).toBeGreaterThan(50_000);
      // One day, by hand, as a spreadsheet.
      await page.getByRole("button", { name: "Report" }).click();
      await sheet.getByLabel("From").fill("2026-11-24");
      await sheet.getByLabel("To").fill("2026-11-24");
      await choose(sheet, "Format", "CSV");
      await snap(page, "36b-report-csv");
      const csv = readFileSync(await save("farelookup-2026-11-24.csv"), "utf8");
      expect(csv.split("\r\n")[0]).toBe("\uFEFFDate,Pickup,Drop-off,Customer,Start time,End time,Working minutes,Driving minutes,Waiting minutes,Miles,Cancelled,Where it came from,Fare,Paid,Still due,Paid over,Tolls,Parking,Charging,Other,Gas,Notes");
      expect(csv).toMatch(/\r\n2026-11-24,/);
    });

    test("owner customers", async ({ page }) => {
      let data: Ledger | null = null;
      await owner(page, {}, ledger => {
        data = ledger;
        for (const job of ledger.tables.fl2_jobs as { id: string; customer?: string | null }[]) {
          if (job.id === "j10") job.customer = "David Cohen";
          if (job.id === "j12") job.customer = "Rivka Stern";
        }
      });
      // On a ride: typing part of a name, in any case, offers the customers already used.
      await page.goto("/dashboard");
      await page.getByRole("button", { name: /^Borough Park → JFK/ }).first().click();
      await page.getByRole("dialog", { name: "Borough Park → JFK" }).getByRole("button", { name: "Edit" }).click();
      const edit = page.getByRole("dialog", { name: "Edit job" });
      await edit.getByLabel("Customer", { exact: true }).fill("cohen");
      const offers = edit.getByRole("group", { name: "Customer suggestions" });
      await expect(offers.getByRole("button")).toHaveText(["David Cohen"]);
      await snap(page, "42-customer");
      await offers.getByRole("button", { name: "David Cohen" }).click();
      await expect(edit.getByLabel("Customer", { exact: true })).toHaveValue("David Cohen");
      await expect(offers).toBeHidden();
      await edit.getByRole("button", { name: "Save" }).click();
      await expect(edit).toBeHidden();
      expect((data as Ledger | null)?.writes.find(write => write.table === "fl2_jobs" && write.method === "PATCH")?.row).toEqual({ customer: "David Cohen" });

      // In a report: all customers, or the ones picked.
      await page.goto("/dashboard?v=week");
      await page.getByRole("button", { name: "Report" }).click();
      const sheet = page.getByRole("dialog", { name: "Report" });
      await expect(sheet.getByRole("button", { name: /^Customers/ })).toContainText("All");
      await sheet.getByRole("button", { name: /^Customers/ }).click();
      const customers = page.getByRole("dialog", { name: "Customers" });
      await expect(customers.getByRole("checkbox")).toHaveText(["David Cohen", "Rivka Stern", "No customer"].map(name => new RegExp("^" + name)));
      await customers.getByRole("button", { name: "Unselect all" }).click();
      await expect(customers.getByRole("checkbox", { checked: true })).toHaveCount(0);
      await customers.getByRole("checkbox", { name: /^David Cohen/ }).click();
      await snap(page, "42b-report-customers");
      await customers.getByRole("button", { name: "Done" }).click();
      await expect(sheet.getByRole("button", { name: /^Customers/ })).toContainText("David Cohen");
      await choose(sheet, "Format", "CSV");
      const download = page.waitForEvent("download");
      await sheet.getByRole("button", { name: "Export" }).click();
      const { readFileSync } = await import("node:fs");
      const csv = readFileSync(await (await download).path(), "utf8").trim().split("\r\n").slice(1);
      expect(csv.length).toBe(2);
      for (const row of csv) expect(row).toMatch(/^2026-11-2\d,Borough Park,JFK,/);
    });

    test("owner report shows", async ({ page }) => {
      let data: Ledger | null = null;
      await owner(page, {}, ledger => {
        data = ledger;
        ledger.tables.fl2_report_shares = [];
        for (const job of ledger.tables.fl2_jobs as { id: string; customer?: string | null }[]) if (job.id === "j10" || job.id === "j12") job.customer = "Blink Express";
      });
      const shared = await captureShareSheet(page);
      await page.goto("/dashboard?v=week");
      await page.getByRole("button", { name: "Report" }).click();
      const sheet = page.getByRole("dialog", { name: "Report" });
      await expect(sheet.getByRole("button", { name: /^Shows/ })).toContainText("All");
      await sheet.getByRole("button", { name: /^Customers/ }).click();
      const customers = page.getByRole("dialog", { name: "Customers" });
      await customers.getByRole("button", { name: "Unselect all" }).click();
      await customers.getByRole("checkbox", { name: /^Blink Express/ }).click();
      await customers.getByRole("button", { name: "Done" }).click();
      // A customer starts with the rides and payments; take-home, car and costs are off.
      await expect(sheet.getByRole("button", { name: /^Shows/ })).toContainText("2 of 5");
      await sheet.getByRole("button", { name: /^Shows/ }).click();
      const shows = page.getByRole("dialog", { name: "Shows" });
      await expect(shows.getByRole("switch")).toHaveCount(5);
      await expect(shows.getByRole("switch", { name: "Take-home" })).not.toBeChecked();
      await expect(shows.getByRole("button", { name: /^Costs/ })).toBeHidden();
      await shows.getByRole("switch", { name: "Costs" }).click();
      await snap(page, "36c-report-shows");
      // Costs on: its own window, a switch for each cost.
      await shows.getByRole("button", { name: /^Costs/ }).click();
      const costs = page.getByRole("dialog", { name: "Costs" });
      await expect(costs.getByRole("switch")).toHaveCount(8);
      await costs.getByRole("switch", { name: "Tolls" }).click();
      await snap(page, "36f-report-costs");
      await expect.poll(() => JSON.stringify((data as Ledger | null)?.writes.filter(write => write.table === "calc_configs"))).toContain('"blink express":{"groups":["rides","payments","costs"]');
      await costs.getByRole("button", { name: "Back" }).click();
      await shows.getByRole("button", { name: "Back" }).click();
      await expect(sheet.getByRole("button", { name: /^Shows/ })).toContainText("3 of 5");
      await sheet.getByRole("button", { name: "Show", exact: true }).click();
      const shown = page.getByRole("dialog", { name: /Blink Express$/ });
      await expect(shown.getByRole("region", { name: "Totals" })).toContainText("Fares");
      await expect(shown.getByRole("region", { name: "Totals" })).not.toContainText("Take-home");
      await snap(page, "36d-report-customer", true);
      await shown.getByRole("button", { name: "Done" }).click();
      await choose(sheet, "Format", "Link");
      await sheet.getByRole("button", { name: "Share" }).click();
      await expect.poll(shared).toHaveLength(1);
      const [link] = await shared();
      const code = /\/r\/([a-f0-9]{32})$/.exec(link?.url ?? "")?.[1] ?? "";
      // What Blink Express opens: the same picks, nothing more.
      await page.goto("/report/" + code);
      await expect(page.getByRole("region", { name: "Totals" })).toContainText("Fares");
      await expect(page.getByRole("region", { name: "Totals" })).not.toContainText("Take-home");
      await expect(page.getByRole("heading", { name: "Car" })).toBeHidden();
      await snap(page, "38c-shared-report-customer", true);
    });

    // Long names show in full, on as many lines as they take, wherever they appear.
    test("long names", async ({ page }) => {
      test.skip(theme === "dark", "one theme is enough");
      const from = "Congregation Yetev Lev D'Satmar, 152 Rodney Street, Williamsburg";
      const to = "Newark Liberty International Airport (EWR) Terminal C Departures";
      const route = from + " → " + to;
      const customer = "Rabbi Yisroel Avrohom Teitelbaum of Congregation Bnei Yoel";
      const car = "Chevrolet Suburban LT 4WD from Brooklyn Car Rentals on Coney Island Avenue";
      await owner(page, {}, data => {
        for (const job of data.tables.fl2_jobs as { id: string; pickup: string; destination: string; customer?: string | null }[]) {
          if (job.id === "j1") Object.assign(job, { pickup: from, destination: to, customer });
          if (job.id === "j10") job.customer = customer;
        }
        for (const rental of data.tables.fl2_rentals as { id: string; vehicle_name: string }[]) if (rental.id === "r1") rental.vehicle_name = car;
      });
      const whole = async (locator: Locator, text: string) => {
        await expect(locator).toContainText(text);
        // Nothing is cut off: the text fits its box, with no ellipsis.
        expect(await locator.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      };

      await page.goto("/dashboard");
      const jobRow = page.getByRole("button", { name: new RegExp("^" + from) }).first();
      await whole(jobRow, to);
      await snap(page, "70-long-today");
      await jobRow.click();
      const job = page.getByRole("dialog", { name: route });
      await whole(job.getByRole("heading", { name: route }), to);
      await snap(page, "70b-long-job");
      await job.getByRole("button", { name: "Edit" }).click();
      const edit = page.getByRole("dialog", { name: "Edit job" });
      await expect(edit.getByLabel("Customer", { exact: true })).toHaveValue(customer);
      await snap(page, "70c-long-customer");

      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Match drives, 1" }).click();
      await whole(page.getByRole("dialog").getByRole("button", { name: new RegExp("^" + from) }), to);
      await snap(page, "70d-long-match");

      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Add" }).click();
      await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /^Drives from Aximote/ }).click();
      await page.getByRole("dialog", { name: "Tue, Nov 24" }).getByRole("button", { name: "More" }).click();
      await page.getByRole("menuitem", { name: "Add a drive" }).click();
      const drive = page.getByRole("dialog", { name: "Add a drive" });
      await drive.getByLabel("From").fill(from);
      await expect(drive.getByLabel("From")).toHaveValue(from);
      // The Job picker: the day's rides by their places' names, then any other ride by search.
      await drive.getByRole("button", { name: /^Job/ }).click();
      const picker = page.getByRole("dialog", { name: "Job" });
      const short = picker.getByRole("button", { name: /^Congregation Yetev Lev D'Satmar → Newark/ });
      await expect(short).toBeVisible();
      await snap(page, "70e-job-picker");
      await picker.getByLabel("Search rides").fill("teitelbaum");
      await expect(picker.getByRole("button", { name: /Sat, Nov 21/ })).toBeVisible();
      await snap(page, "70e2-job-search");
      await picker.getByLabel("Search rides").fill("");
      await short.click();
      await expect(picker).toBeHidden();
      await whole(drive.getByRole("button", { name: /^Job/ }), to);
      await snap(page, "70e3-long-drive");

      await page.goto("/dashboard?v=rental");
      await whole(page.getByRole("button", { name: /recovered/ }), car);
      await page.getByRole("button", { name: /recovered/ }).evaluate(card => card.scrollIntoView({ block: "center" }));
      await snap(page, "70f-long-rental");

      await page.goto("/dashboard?v=week");
      await page.getByRole("button", { name: "Report" }).click();
      const sheet = page.getByRole("dialog", { name: "Report" });
      await sheet.getByRole("button", { name: /^Customers/ }).click();
      const customers = page.getByRole("dialog", { name: "Customers" });
      await customers.getByRole("button", { name: "Unselect all" }).click();
      await customers.getByRole("checkbox", { name: new RegExp("^" + customer) }).click();
      await whole(customers.getByRole("checkbox", { name: new RegExp("^" + customer) }), customer);
      await snap(page, "70g-long-customers");
      await customers.getByRole("button", { name: "Done" }).click();
      await whole(sheet.getByRole("button", { name: /^Customers/ }), customer);
      await snap(page, "70h-long-report");

      await page.goto("/?f=" + encodeURIComponent(from) + "&t=" + encodeURIComponent(to));
      await expect(page.getByText(to).first()).toBeVisible();
      await snap(page, "70i-long-quote");
    });

    test("owner report link", async ({ page }) => {
      await owner(page, {}, data => { data.tables.fl2_report_shares = []; });
      const shared = await captureShareSheet(page);
      await page.goto("/dashboard?v=week");
      await page.getByRole("button", { name: "Report" }).click();
      const sheet = page.getByRole("dialog", { name: "Report" });
      await choose(sheet, "Format", "Link");
      await expect(sheet.getByRole("button", { name: "Share" })).toBeVisible();
      await snap(page, "37-report-link");
      await sheet.getByRole("button", { name: "Share" }).click();
      await expect(sheet).toBeHidden();
      await expect.poll(shared).toHaveLength(1);
      const [link] = await shared();
      const code = /\/r\/([a-f0-9]{32})$/.exec(link?.url ?? "")?.[1] ?? "";
      expect(code).toHaveLength(32);

      // What the car's owner opens: the week as it stood, each ride with its own details.
      await page.goto("/report/" + code);
      await expect(page.getByRole("heading", { name: "Nov 21 – 27, 2026" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Totals" })).toContainText("Take-home");
      await expect(page.getByRole("heading", { name: "Car" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
      await snap(page, "38-shared-report");
      await snap(page, "38a-shared-report-full", true);

      // The link works until it's turned off in Settings.
      await page.goto("/settings");
      await page.getByRole("button", { name: "Sharing" }).click();
      await page.getByRole("button", { name: /^Report links/ }).click();
      const links = page.getByRole("dialog", { name: "Report links" });
      await expect(links.getByRole("button", { name: /^Nov 21 – 27, 2026/ })).toBeVisible();
      await snap(page, "39-report-links");
      await links.getByRole("button", { name: /^Nov 21 – 27, 2026/ }).click();
      await page.getByRole("dialog", { name: "Nov 21 – 27, 2026" }).getByRole("button", { name: "Turn off link" }).click();
      await expect(links.getByText("No report links")).toBeVisible();
      await page.goto("/report/" + code);
      await expect(page.getByText("This report link was turned off.")).toBeVisible();
    });

    test("owner jobs, drives and money", async ({ page }) => {
      await owner(page);
      await page.goto("/dashboard");
      await page.getByRole("button", { name: /^Borough Park → JFK/ }).first().click();
      const job = page.getByRole("dialog", { name: "Borough Park → JFK" });
      await expect(job).toBeVisible();
      await snap(page, "36-job");
      await job.getByRole("button", { name: "More" }).click();
      await snap(page, "36b-job-more");
      await page.keyboard.press("Escape");
      await job.getByRole("button", { name: "Edit" }).click();
      await expect(page.getByRole("dialog", { name: "Edit job" })).toBeVisible();
      await snap(page, "37-job-edit");

      await page.goto("/dashboard");
      await page.getByRole("button", { name: /^Transactions/ }).click();
      await expect(page.getByRole("dialog", { name: /Nov 24/ })).toBeVisible();
      await snap(page, "38-transactions");

      await page.goto("/dashboard");
      await page.getByRole("button", { name: /^Close out/ }).click();
      await expect(page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Close day" }) })).toBeVisible();
      await snap(page, "39-closeout");

      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Add" }).click();
      await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /^Drives from Aximote/ }).click();
      const drives = page.getByRole("dialog", { name: "Tue, Nov 24" });
      await drives.getByRole("button", { name: "More" }).click();
      await page.getByRole("menuitem", { name: "Add a drive" }).click();
      await expect(page.getByRole("dialog", { name: "Add a drive" })).toBeVisible();
      await snap(page, "35b-add-drive");

      await page.goto("/dashboard?v=all");
      await expect(page.getByRole("region", { name: "Take-home" })).toBeVisible();
      await snap(page, "31c-today-all");
      await page.goto("/dashboard?v=rental");
      await page.getByRole("button", { name: /recovered/ }).click();
      await expect(page.getByRole("dialog", { name: "Suburban LT" }).or(page.getByRole("dialog", { name: "Rental payments" }))).toBeVisible();
      await snap(page, "32b-rental-payments");
      await page.getByRole("button", { name: "Add a payment" }).click();
      await expect(page.getByRole("dialog", { name: "Rental payment" })).toBeVisible();
      await snap(page, "32c-rental-add-payment");
    });

    test("a job with money paid out for it", async ({ page }) => {
      await owner(page, {}, data => {
        data.tables.fl2_jobs?.push({ id: "paid-out", business_date: "2026-11-24", pickup: "Williamsburg Park", destination: "Paid standby", customer: "Avi Cohen",
          status: "completed", review_state: "confirmed", fare: 250, working_minutes: 150, waiting_minutes: 150, driving_minutes: 0, rental_id: "r1",
          rental_hourly_snapshot: 15.63, started_at: "2026-11-24T15:30:00Z", ended_at: "2026-11-24T18:00:00Z", source: "whatsapp", drive_ids: [],
          notes: "Fare includes $93.69 charging and $14 parking paid out for the customer." });
        data.tables.fl2_expenses?.push(
          { id: "c1", job_id: "paid-out", job_ids: [], business_date: "2026-11-24", category: "other", amount: 58.88, review_state: "confirmed", source: "manual", notes: null },
          { id: "c2", job_id: "paid-out", job_ids: [], business_date: "2026-11-24", category: "other", amount: 34.81, review_state: "confirmed", source: "manual", notes: null },
          { id: "c3", job_id: "paid-out", job_ids: [], business_date: "2026-11-24", category: "parking", amount: 14, review_state: "confirmed", source: "manual", notes: null });
        data.tables.fl2_payments?.push({ id: "pp", job_id: "paid-out", received_on: "2026-11-24", received_at: "2026-11-24T19:45:00Z", method: "Zelle", amount: 250 });
        data.tables.fl2_rides = [{ id: "ride", ride_date: "2026-11-24", first_stop_at: "2026-11-24T15:30:00Z", start_place: "Home", stops: ["Williamsburg Park"], end_place: "Home",
          customer: "Avi Cohen", fare: 250, status: "done", job_id: "paid-out", leave_at: "2026-11-24T15:05:00Z", legs: [{ minutes: 20, miles: 4.1 }, { minutes: 22, miles: 4.3 }], tolls: 0, traffic: true }];
      });
      // Tall enough for the whole sheet in one picture.
      await page.setViewportSize({ width: 393, height: 1900 });
      await page.goto("/dashboard");
      await page.getByRole("button", { name: /^Williamsburg Park → Paid standby/ }).click();
      const job = page.getByRole("dialog", { name: "Williamsburg Park → Paid standby" });
      await expect(job.getByText("You keep")).toBeVisible();
      await expect(job).toContainText("$103.23");
      await snap(page, "36c-job-costs");
      await job.getByRole("button", { name: /^Count, / }).click();
      await page.getByRole("menuitemradio", { name: "Money out", exact: true }).click();
      await expect(job).toContainText("$142.31");
      await snap(page, "36d-job-money-out");
      await job.getByRole("button", { name: /^Planned ride/ }).click();
      await expect(page.getByRole("dialog", { name: "Planned ride" })).toBeVisible();
      await snap(page, "36e-planned-ride");
    });

    // Matching drives, from the row on Today to where it ends, in each of its states; one makes a new job for the last drive.
    for (const state of ["all", "one", "after-hours", "new-job"] as const) {
      test("matching drives, " + state, async ({ page }) => {
        test.skip(theme === "dark" && state !== "all", "one state in dark is enough");
        // 5:30 PM on the 26th, or 8:30 PM, after the day's work.
        await page.clock.setFixedTime(new Date(state === "after-hours" ? "2026-11-27T01:30:00Z" : "2026-11-26T22:30:00Z"));
        const day = ledger();
        const job = { status: "completed", review_state: "unverified", business_date: "2026-11-26", customer: null, working_minutes: null, waiting_minutes: 0,
          driving_minutes: null, rental_id: "r1", rental_hourly_snapshot: 15.63, started_at: null, drive_ids: null };
        day.tables.fl2_jobs = [
          ...(day.tables.fl2_jobs ?? []).filter(row => (row as { business_date: string }).business_date !== "2026-11-26"),
          { ...job, id: "j20", pickup: "Borough Park", destination: "JFK", fare: 85, created_at: "2026-11-26T13:47:00Z" },
          { ...job, id: "j21", pickup: "JFK", destination: "Williamsburg", fare: 65, created_at: "2026-11-26T15:22:00Z" },
        ];
        day.tables.fl2_segments = (day.tables.fl2_segments ?? []).filter(row => (row as { business_date: string }).business_date !== "2026-11-26");
        day.tables.fl2_payments?.push({ id: "p20", job_id: "j20", received_on: "2026-11-26", amount: 85 });
        day.tables.fl2_reconciliations = [];
        await mockDatabase(page, new Map(), day);
        await signInAsOwner(page);
        await page.route("**/www.hebcal.com/**", route => route.abort());
        // Made-up routes around Brooklyn and Queens, as Aximote's route export sends them.
        const routes: Record<string, [number, number][]> = {
          m1: [[40.6345, -73.996], [40.639, -73.9905], [40.633, -73.984], [40.629, -73.99], [40.6345, -73.996]],
          m2: [[40.6345, -73.996], [40.625, -73.979], [40.614, -73.96], [40.604, -73.92], [40.605, -73.88], [40.625, -73.83], [40.647, -73.79], [40.6413, -73.7781]],
          m3: [[40.6413, -73.7781], [40.66, -73.81], [40.68, -73.87], [40.695, -73.93], [40.7081, -73.9571]],
          m4: [[40.7081, -73.9571], [40.69, -73.975], [40.665, -73.985], [40.6345, -73.996]],
        };
        routes.m5 = [...(routes.m2 ?? [])].slice(0, 6);
        // For a new job, the last drive is named as Aximote names most: by town, which isn't a stop on the price list.
        const last = state === "new-job"
          ? { source_key: "api:v1:m5", started_at: "2026-11-26T16:00:00Z", ended_at: "2026-11-26T16:35:00Z", distance_mi: 14.2, duration_minutes: 35, fuel_gallons: 1.1, origin: "Brooklyn", destination: "New York" }
          : { source_key: "api:v1:m4", started_at: "2026-11-26T16:00:00Z", ended_at: "2026-11-26T16:25:00Z", distance_mi: 6.3, duration_minutes: 25, fuel_gallons: 0.5, origin: "Williamsburg", destination: "Borough Park" };
        await ownerAximote(page, route => {
          const trip = new URL(route.request().url()).searchParams.get("tripId");
          if (trip) return route.fulfill({ body: gpxTrack(routes[trip] ?? []), contentType: "application/gpx+xml" });
          return route.fulfill({ json: { trips: [
          { source_key: "api:v1:m1", started_at: "2026-11-26T12:40:00Z", ended_at: "2026-11-26T12:55:00Z", distance_mi: 3.2, duration_minutes: 15, fuel_gallons: 0.25, origin: "Borough Park", destination: "Borough Park" },
          { source_key: "api:v1:m2", started_at: "2026-11-26T13:00:00Z", ended_at: "2026-11-26T13:45:00Z", distance_mi: 18.4, duration_minutes: 45, fuel_gallons: 1.4, origin: "Borough Park", destination: "JFK" },
          { source_key: "api:v1:m3", started_at: "2026-11-26T14:30:00Z", ended_at: "2026-11-26T15:20:00Z", distance_mi: 16.1, duration_minutes: 50, fuel_gallons: 1.3, origin: "JFK", destination: "Williamsburg" },
          last,
          ] } });
        });
        // The route is drawn: the street map once it settles, or the route's shape where no map can be drawn.
        const routeDrawn = (scope: Locator) => expect(scope.locator('[data-ready="true"], svg[aria-label="Route"]').first()).toBeVisible({ timeout: 20_000 });
        const name = (step: string) => "60-" + state + "-" + step;
        await page.goto("/dashboard?d=2026-11-26");
        const row = page.getByRole("button", { name: "Match drives, 4" });
        await expect(row).toBeVisible();
        await snap(page, name("1-home"));
        await row.click();
        const timeline = page.getByRole("dialog", { name: "Thu, Nov 26" });
        await expect(timeline.getByRole("button", { name: /^Match the/ })).toHaveCount(4);
        await snap(page, name("2-timeline"));
        const match = page.getByRole("dialog", { name: "Match drive" });
        if (state === "one") {
          // One drive, opened on its own, goes back to the day, into its job.
          await timeline.getByRole("button", { name: /^Match the 8:00/ }).click();
          await expect(match.getByRole("button", { name: "Confirm" })).toBeVisible();
          await routeDrawn(match);
          await snap(page, name("3-drive"));
          await match.getByRole("button", { name: "Confirm" }).click();
          await expect(match).toBeHidden();
          await expect(timeline.getByRole("button", { name: /^Match the/ })).toHaveCount(3);
          await snap(page, name("4-back-to-day"));
          return;
        }
        // All of them, one after another.
        await timeline.getByRole("button", { name: "Match 4 drives" }).click();
        await expect(match).toContainText("1 of 4");
        await routeDrawn(match);
        await snap(page, name("3-drive"));
        if (state === "all") {
          // The route, full size, then back to matching.
          await match.getByRole("button", { name: "Route" }).click();
          const full = page.getByRole("dialog", { name: /^\d{1,2}:\d{2}.* drive$/ });
          await routeDrawn(full);
          await snap(page, name("3b-route"));
          await full.getByRole("button", { name: "Close" }).click();
          await expect(full).toBeHidden();
        }
        await match.getByRole("button", { name: "Confirm" }).click();
        await expect(match).toContainText("2 of 4");
        await routeDrawn(match);
        await snap(page, name("4-next-drive"));
        await match.getByRole("button", { name: "Confirm" }).click();
        await expect(match).toContainText("3 of 4");
        await match.getByRole("button", { name: "Confirm" }).click();
        await expect(match).toContainText("4 of 4");
        await routeDrawn(match);
        // The drive soon after the last job is taken for the drive back from it.
        await expect(match).toContainText("JFK → Williamsburg");
        await expect(match).toContainText("Drive back empty");
        await snap(page, name("5-last-drive"));
        const change = page.getByRole("dialog", { name: /^11:00.*drive$/ });
        if (state === "new-job") {
          // It was a ride not logged yet: change it.
          await match.getByRole("button", { name: "Change" }).click();
          await routeDrawn(change);
          // A job that isn't logged yet, made from the drive: its stops picked, its fare from the price list.
          await change.getByRole("button", { name: "New job" }).click();
          const newJob = page.getByRole("dialog", { name: "New job" });
          await routeDrawn(newJob);
          await expect(newJob.getByRole("button", { name: "Add" })).toBeDisabled();
          await snap(page, name("6a-new-job"));
          await newJob.getByRole("button", { name: /^Pickup/ }).click();
          await page.getByRole("dialog", { name: "Pickup" }).getByRole("button", { name: "Borough Park" }).first().click();
          await newJob.getByRole("button", { name: /^Drop-off/ }).click();
          await page.getByRole("dialog", { name: "Drop-off" }).getByRole("button", { name: /^Islip/ }).first().click();
          await expect(newJob.getByLabel("Fare")).toHaveValue("135");
          await snap(page, name("6b-new-job-filled"));
          await newJob.getByRole("button", { name: "Add" }).click();
          await expect(newJob).toBeHidden();
          // Back in the list, picked, as the ride itself.
          await expect(change.getByRole("button", { name: "Borough Park → Islip" })).toHaveAttribute("aria-pressed", "true");
          await expect(change.getByRole("button", { name: "With passenger" })).toHaveAttribute("aria-pressed", "true");
          await snap(page, name("6c-change"));
          await change.getByRole("button", { name: "Save" }).click();
        } else {
          await match.getByRole("button", { name: "Confirm" }).click();
          // It joined that job as the drive back.
          await expect.poll(() => day.writes.some(write => write.table === "fl2_segments" && write.method === "PATCH"
            && (write.row as { job_id?: string; category?: string }).job_id === "j21" && (write.row as { category?: string }).category === "empty_return")).toBe(true);
        }
        if (state === "after-hours") {
          // After the day's work, the last drive leads on to closing the day.
          const closeout = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Close day" }) });
          await expect(closeout).toBeVisible();
          await snap(page, name("7-closeout"));
          await closeout.getByRole("button", { name: "Close day" }).click();
          await expect(closeout).toBeHidden();
        }
        // Back where it started: the row says they're all matched, or that the day is closed.
        await expect(page.getByRole("button", { name: state === "after-hours" ? "Drives, day closed" : "Drives, all matched" })).toBeVisible();
        await snap(page, name("8-home-after"));
        if (state === "new-job") {
          // The job was saved first, then the drive joined it with its working time.
          const made = day.writes.find(write => write.table === "fl2_jobs" && write.method === "POST")?.row as { id: string; pickup: string; destination: string; fare: number; business_date: string } | undefined;
          expect(made).toMatchObject({ pickup: "Borough Park", destination: "Islip", fare: 135, business_date: "2026-11-26" });
          expect(day.writes.some(write => write.table === "fl2_payments" && (write.row as { job_id?: string }).job_id === made?.id)).toBe(true);
          expect(day.writes.some(write => write.table === "fl2_save_actuals" && (write.row as { p_job?: string; p_driving?: number }).p_job === made?.id
            && (write.row as { p_driving?: number }).p_driving === 35)).toBe(true);
          await page.getByRole("button", { name: "Drives, all matched" }).click();
          await expect(timeline.getByText("Borough Park → Islip")).toBeVisible();
          await snap(page, name("9-day"));
        }
      });
    }

    // The drive home after a ride that ran past midnight: the work day runs to 4 AM, so it shows on the night before, suggested as that ride's drive back; the next day's rides are offered too.
    test("matching the drive home after midnight", async ({ page }) => {
      test.skip(theme === "dark", "light is enough");
      // 9 AM on Friday the 27th.
      await page.clock.setFixedTime(new Date("2026-11-27T14:00:00Z"));
      const day = ledger();
      const job = { status: "completed", review_state: "confirmed", customer: null, waiting_minutes: 0, rental_id: "r1", rental_hourly_snapshot: 15.63 };
      day.tables.fl2_jobs = [
        ...(day.tables.fl2_jobs ?? []).filter(row => !["2026-11-26", "2026-11-27"].includes((row as { business_date: string }).business_date)),
        // Thursday evening's ride ended at 12:40 AM.
        { ...job, id: "j40", business_date: "2026-11-26", pickup: "Monsey", destination: "JFK", fare: 195, working_minutes: 90, driving_minutes: 90, started_at: "2026-11-27T04:10:00Z", drive_ids: ["n1"], created_at: "2026-11-27T05:41:00Z" },
        { ...job, id: "j41", business_date: "2026-11-27", pickup: "Borough Park", destination: "LGA", fare: 75, working_minutes: 50, driving_minutes: 50, started_at: "2026-11-27T12:30:00Z", drive_ids: [], created_at: "2026-11-27T13:30:00Z" },
      ];
      day.tables.fl2_segments = [
        ...(day.tables.fl2_segments ?? []).filter(row => !["2026-11-26", "2026-11-27"].includes((row as { business_date: string }).business_date)),
        { id: "n1", job_id: "j40", business_date: "2026-11-26", category: "passenger", source: "aximote", source_key: "api:v1:n1", started_at: "2026-11-27T04:10:00Z", ended_at: "2026-11-27T05:40:00Z", distance_mi: 41.5, duration_minutes: 90, reported_fuel_cost: 11.2, origin: "Monsey", destination: "JFK" },
      ];
      day.tables.fl2_reconciliations = [];
      await mockDatabase(page, new Map(), day);
      await signInAsOwner(page);
      await page.route("**/www.hebcal.com/**", route => route.abort());
      await ownerAximote(page, route => {
        const trip = new URL(route.request().url()).searchParams.get("tripId");
        if (trip) return route.fulfill({ body: gpxTrack([[40.6413, -73.7781], [40.66, -73.81], [40.65, -73.9], [40.6345, -73.996]]), contentType: "application/gpx+xml" });
        return route.fulfill({ json: { trips: [
          { source_key: "api:v1:n2", started_at: "2026-11-27T05:57:00Z", ended_at: "2026-11-27T07:13:00Z", distance_mi: 47.6, duration_minutes: 76, fuel_gallons: 3.4, origin: "JFK", destination: "Borough Park" },
        ] } });
      });
      await page.goto("/dashboard?d=2026-11-26");
      await page.getByRole("button", { name: "Match drives, 1" }).click();
      const timeline = page.getByRole("dialog", { name: "Thu, Nov 26" });
      await timeline.getByRole("button", { name: /^Match the 12:57/ }).click();
      const match = page.getByRole("dialog", { name: "Match drive" });
      await expect(match).toContainText("Monsey → JFK");
      await expect(match).toContainText("Drive back empty");
      await snap(page, "61-night-1-match");
      await match.getByRole("button", { name: "Change" }).click();
      const change = page.getByRole("dialog", { name: /^12:57.*drive$/ });
      // Thursday night's ride first, then Friday's, which an overnight drive may also belong to.
      await expect(change.getByRole("button", { name: /^Monsey → JFK/ })).toHaveAttribute("aria-pressed", "true");
      await expect(change.getByRole("button", { name: /^Borough Park → LGA/ })).toBeVisible();
      await snap(page, "61-night-2-change");
      await change.getByRole("button", { name: "Save" }).click();
      await expect(match).toBeHidden();
      await expect.poll(() => day.writes.some(write => write.table === "fl2_segments" && write.method === "PATCH"
        && (write.row as { job_id?: string }).job_id === "j40" && (write.row as { category?: string }).category === "empty_return")).toBe(true);
      // The ride takes the drive home: its working time and its drives.
      const actuals = day.writes.find(write => write.table === "fl2_save_actuals")?.row as { p_job?: string; p_drives?: string[] } | undefined;
      expect(actuals?.p_job).toBe("j40");
      expect(actuals?.p_drives).toHaveLength(2);
    });

    test("owner Get price, address suggestions and Google key", async ({ page }) => {
      await owner(page);
      // Google answers only on a press (test data).
      let found = true;
      await page.route("**/functions/v1/directions", async route => {
        const body = route.request().postDataJSON() as { ask?: boolean };
        if (!body.ask) await route.fulfill({ json: { none: true, ready: true } });
        else if (found) await route.fulfill({ json: { miles: 15.6, minutes: 30, tolls: 14.92 } });
        else await route.fulfill({ status: 404, json: { error: "not found" } });
      });
      await page.goto("/?f=LaGuardia&t=" + encodeURIComponent("Riverdale / Bronx"));
      await expect(page.getByRole("button", { name: /Calculated\s*Get price/ })).toBeVisible();
      await snap(page, "23b-get-price");
      await page.getByRole("button", { name: /Calculated\s*Get price/ }).click();
      await expect(page.getByRole("region", { name: "Price" })).toContainText("Base$59.14");
      await snap(page, "23c-got-price");
      found = false;
      await page.goto("/?f=Monsey&t=Williamsburg");
      const price = page.getByRole("region", { name: "Price" });
      await price.getByRole("button", { name: /Calculated\s*Get price/ }).click();
      await expect(price.getByText("Not found")).toBeVisible();
      await snap(page, "23d-not-found");

      // Typing never asks Google; Search Google asks once, on the press.
      const searches: unknown[] = [];
      await page.route("**/functions/v1/places", async route => {
        const body = route.request().postDataJSON() as { kind: string };
        if (body.kind === "suggest") searches.push(body);
        await route.fulfill({ json: body.kind === "pick" ? { label: "1274 50th St, Brooklyn, NY" } : { suggestions: [
          { placeId: "p1", label: "1274 50th St, Brooklyn, NY", main: "1274 50th St", secondary: "Brooklyn, NY" },
          { placeId: "p2", label: "1274 50th St, Union City, NJ", main: "1274 50th St", secondary: "Union City, NJ" },
        ] } });
      });
      await page.goto("/?f=Monsey");
      await page.getByRole("button", { name: /^Drop-off/ }).click();
      await page.getByRole("searchbox", { name: "Search drop-offs" }).pressSequentially("1274 50th", { delay: 60 });
      await expect(page.getByRole("button", { name: "Search Google" })).toBeVisible();
      await page.waitForTimeout(800);
      expect(searches).toHaveLength(0);
      await snap(page, "23e-search-google");
      await page.getByRole("button", { name: "Search Google" }).click();
      await expect(page.getByRole("button", { name: /Brooklyn, NY/ })).toBeVisible();
      expect(searches).toHaveLength(1);
      await snap(page, "23f-address-suggestions");
      await page.getByRole("button", { name: /Brooklyn, NY/ }).click();
      // Picked once, it matches while typing next time, still with no ask.
      await expect(page).toHaveURL(/t=1274/);
      await page.getByRole("button", { name: /^Drop-off/ }).click();
      await page.getByRole("searchbox", { name: "Search drop-offs" }).fill("1274");
      await expect(page.getByRole("button", { name: "1274 50th St, Brooklyn, NY", exact: true })).toBeVisible();
      expect(searches).toHaveLength(1);
      await snap(page, "23g-picked-address");

      await page.goto("/settings");
      await page.getByRole("button", { name: "Connections" }).click();
      await page.getByRole("button", { name: /^Google key/ }).click();
      await expect(page.getByRole("dialog", { name: "Google key" })).toBeVisible();
      await snap(page, "46-google-key");
      await page.route("**/functions/v1/places", route => route.fulfill({ status: 400, json: { error: "Routes API is off for this key." } }));
      await page.getByRole("dialog", { name: "Google key" }).getByLabel("API key").fill("AIzaSyTestTestTestTestTestTestTest");
      await page.getByRole("button", { name: "Test", exact: true }).click();
      await expect(page.getByText("Routes API is off for this key.")).toBeVisible();
      await snap(page, "46b-google-key-bad");
    });

    test("owner Settings", async ({ page }) => {
      await owner(page);
      await page.goto("/settings");
      await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
      await snap(page, "40-settings");
      for (const [group, row, dialog, name] of [["My costs", /^Rates/, "Rates", "41-rates"], ["Places", /^Home/, "Home", "42-own-place"], ["Sharing", /^Vehicle/, "Vehicle", "43-vehicle"], ["My costs", /^Add rental period/, "New rental period", "44-rental"], ["Connections", /^Aximote/, "Aximote", "45-owner-aximote"]] as const) {
        await page.goto("/settings");
        await page.getByRole("button", { name: group, exact: true }).click();
        await snap(page, name + "-group");
        await page.getByRole("button", { name: row }).click();
        await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
        await snap(page, name);
      }
    });
  });
}
