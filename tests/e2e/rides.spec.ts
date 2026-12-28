import type { Locator, Page } from "@playwright/test";
import { choose, emptyLedger, expect, mockDatabase, signInAsOwner, test } from "./fixtures";

/** A small JPEG that CI prints for review, like the screen walk's. */
const review = (name: string) => ({ path: `test-results/screens/review/light-${name}.jpg`, type: "jpeg" as const, quality: 80, scale: "css" as const });

test("a ride is planned in Routes with its stops, and done, it becomes a job on Dashboard", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-08T17:30:00Z"));
  const ledger = emptyLedger();
  ledger.tables.fl2_rides = [];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  // The drive is worked out on the server and saved on the ride, as the ride-alerts function does.
  await page.route("**/functions/v1/ride-alerts", async route => {
    const { ride: id } = route.request().postDataJSON() as { ride: string };
    const ride = ledger.tables.fl2_rides?.find(row => (row as { id?: string }).id === id);
    const timing = { leave_at: "2026-12-08T19:10:00.000Z", legs: [{ minutes: 45, miles: 12.3 }, { minutes: 10, miles: 2 }, { minutes: 50, miles: 35 }], tolls: 17.63, traffic: true };
    if (ride) Object.assign(ride, timing);
    await route.fulfill({ json: timing });
  });
  await page.goto("/routes");
  await expect(page.getByRole("heading", { name: "Routes", level: 1 })).toBeVisible();
  // The plus asks which: a ride or a delivery route.
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("menuitem", { name: "Ride" }).click();
  const sheet = page.getByRole("dialog", { name: "New ride" });
  await sheet.getByLabel("First stop").fill("14:55");
  await sheet.getByLabel("Start").fill("13th Ave & 50th St");
  await sheet.getByLabel("1", { exact: true }).fill("1520 49th St");
  await sheet.getByRole("button", { name: "Add stop" }).click();
  await sheet.getByLabel("2", { exact: true }).fill("1180 55th St");
  await sheet.getByLabel("End").fill("27 Main St, Monsey");
  await sheet.getByLabel("Fare").fill("225");
  await page.screenshot(review("96a-new-ride"));
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = ledger.writes.find(write => write.table === "fl2_rides" && write.method === "POST")?.row as Record<string, unknown>;
  expect(saved).toMatchObject({ ride_date: "2026-12-08", first_stop_at: "2026-12-08T19:55:00.000Z", start_place: "13th Ave & 50th St", stops: ["1520 49th St", "1180 55th St"], end_place: "27 Main St, Monsey", fare: 225 });
  // The ride waits under its day.
  const row = page.getByRole("button", { name: /13th Ave & 50th St → 27 Main St, Monsey/ });
  await expect(row).toContainText("Leave 2:10 PM · First stop 2:55 PM · 2 stops");
  await expect(row).toContainText("$225");
  await page.screenshot(review("96b-routes-with-ride"));
  // Unchanged, it's marked done, and becomes the day's job, paid.
  await row.click();
  const open = page.getByRole("dialog", { name: "Ride" });
  await expect(open.getByText("1 hr 45 min · 49.3 mi")).toBeVisible();
  await expect(open.getByText("$17.63")).toBeVisible();
  await page.screenshot(review("96c-ride"));
  await open.getByRole("button", { name: "Done" }).click();
  await expect(open).toBeHidden();
  await expect.poll(() => ledger.writes.find(write => write.table === "fl2_jobs")?.row).toMatchObject({ pickup: "13th Ave & 50th St", destination: "27 Main St, Monsey", fare: 225, status: "completed", business_date: "2026-12-08" });
  const job = ledger.writes.find(write => write.table === "fl2_jobs")?.row as { id: string };
  expect(ledger.writes.find(write => write.table === "fl2_payments")?.row).toMatchObject({ job_id: job.id, amount: 225 });
  expect(ledger.writes.find(write => write.table === "fl2_rides" && write.method === "PATCH")?.row).toEqual({ status: "done", job_id: job.id });
});

test("Dashboard opens on the period chosen in Settings", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-08T17:30:00Z"));
  const ledger = emptyLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Day" }).click();
  await page.getByRole("button", { name: /^Default period/ }).click();
  await page.getByRole("dialog", { name: "Default period" }).getByRole("button", { name: /^Week/ }).click();
  await expect.poll(() => ledger.writes.some(write => write.table === "calc_configs" && JSON.stringify(write.row).includes("\"dashboardPeriod\":\"week\""))).toBe(true);
  // The old address lands on Dashboard, on the week.
  await page.goto("/today");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Period, / })).toContainText(/week/i);
});

/** A sheet has finished sliding up before its picture. */
const landed = (sheet: Locator) => expect.poll(() => sheet.evaluate(element => element.getAnimations().length)).toBe(0);

const device = (endpoint: string, more: Record<string, unknown> = {}) => ({
  endpoint, p256dh: "p256", auth: "auth", name: null, model: null, alerts_on: true, alerts: {}, created_at: "2026-12-28T16:42:15Z", seen_at: "2026-12-28T16:42:15Z", ...more,
});

/** This phone's push service; `signedUp` is the endpoint it's signed up with, or an old key's leftover with `oldKey`. */
async function phone(page: Page, { signedUp, oldKey = false }: { signedUp: string; oldKey?: boolean }) {
  await page.addInitScript(({ signedUp, oldKey }) => {
    let kept: unknown = null;
    const made = (key: Uint8Array, endpoint: string) => ({
      endpoint, options: { applicationServerKey: key.buffer }, toJSON: () => ({ endpoint, keys: { p256dh: "p256", auth: "auth" } }), unsubscribe: async () => { kept = null; return true; },
    });
    kept = made(new Uint8Array(65).fill(oldKey ? 9 : 4), signedUp);
    const pushManager = {
      getSubscription: async () => kept,
      subscribe: async ({ applicationServerKey: key }: { applicationServerKey: Uint8Array }) => {
        if (kept) throw new DOMException("another key", "InvalidStateError");
        return (kept = made(key, "https://push.test/new"));
      },
    };
    const notification = { permission: oldKey ? "default" : "granted", requestPermission: async () => (notification.permission = "granted") };
    Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
    Object.defineProperty(window, "Notification", { value: notification, configurable: true });
    Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({ pushManager }), addEventListener() {}, register: async () => ({ update: async () => undefined }) }, configurable: true });
  }, { signedUp, oldKey });
}

/** The alert sender: gives the key, and says how many devices an alert reached. */
async function alertSender(page: Page, sent: () => number) {
  const calls: { kind: string; endpoint?: string }[] = [];
  await page.route("**/functions/v1/ride-alerts", route => {
    const body = route.request().postDataJSON() as { kind: string; endpoint?: string };
    calls.push(body);
    return route.fulfill({ json: body.kind === "key" ? { key: Buffer.alloc(65, 4).toString("base64url") } : { sent: sent() } });
  });
  return calls;
}

test("alerts are set by device: each has its own kinds, name, test and way off the list", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-28T17:30:00Z"));
  const ledger = emptyLedger();
  // The phone signed up before devices had a name, a model or picks.
  ledger.tables.fl2_push_subscriptions = [
    device("https://push.test/ipad", { model: "iPad", alerts: { noLeave: false, flightLate: false, flightAir: false, flightTime: false, flightLanded: false }, seen_at: "2026-12-25T15:00:00Z" }),
    device("https://push.test/phone"),
  ];
  ledger.tables.fl2_rides = [{ id: "r1", ride_date: "2026-12-29", first_stop_at: "2026-12-29T14:00:00Z", start_place: "Home", stops: ["Crown Heights, Brooklyn"], end_place: "Newark Airport", status: "upcoming", leave_at: "2026-12-29T13:30:00.000Z", alerted_at: null }];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await phone(page, { signedUp: "https://push.test/phone" });
  const calls = await alertSender(page, () => 1);
  const row = (endpoint: string) => ledger.tables.fl2_push_subscriptions?.find(item => (item as { endpoint: string }).endpoint === endpoint) as Record<string, unknown> | undefined;
  await page.goto("/settings");
  await page.getByRole("button", { name: "Alerts" }).click();
  const alerts = page.getByRole("dialog", { name: "Alerts" });
  // The one in hand comes first, still on, by what it is.
  const mine = alerts.getByRole("button", { name: /This phone/ });
  await expect(mine).toContainText("iPhone");
  await expect(mine).toContainText("6 alerts on");
  await expect(alerts.getByRole("button", { name: /^iPad/ })).toContainText("Used Friday");
  await expect(alerts.getByRole("button", { name: /^iPad/ })).toContainText("Head out only");
  await expect(alerts.getByRole("button", { name: "Alert me, At leave time" })).toBeVisible();
  await expect(alerts.getByRole("button", { name: "Airport, 20 min after landing" })).toBeVisible();
  // Using the app noted it as used now, and signed nothing up.
  await expect.poll(() => row("https://push.test/phone")?.model).toBe("iPhone");
  expect(ledger.writes.filter(write => write.table === "fl2_push_subscriptions" && write.method === "POST")).toHaveLength(0);

  // One kind off on this phone leaves the iPad as it was.
  await mine.click();
  const sheet = page.getByRole("dialog", { name: "iPhone", exact: true });
  await expect(sheet.getByRole("switch", { name: "Alerts" })).toBeChecked();
  await expect(sheet.getByRole("switch", { name: "Not paid" })).not.toBeChecked();
  await sheet.getByRole("switch", { name: "Took off" }).click();
  await expect.poll(() => row("https://push.test/phone")?.alerts).toEqual({ flightAir: false });
  await sheet.getByRole("switch", { name: "Not paid" }).click();
  await expect.poll(() => row("https://push.test/phone")?.alerts).toEqual({ flightAir: false, notPaid: true });
  expect(row("https://push.test/ipad")?.alerts).toMatchObject({ noLeave: false, flightAir: false });
  await sheet.getByRole("button", { name: "Send test alert" }).click();
  await expect(sheet.getByRole("status")).toHaveText("✓ Sent");
  expect(calls.at(-1)).toEqual({ kind: "test", endpoint: "https://push.test/phone" });
  await sheet.getByRole("button", { name: /^Name/ }).click();
  const naming = page.getByRole("dialog", { name: "Name", exact: true });
  await naming.getByLabel("Name").fill("Car phone");
  await naming.getByRole("button", { name: "Done" }).click();
  await expect(naming).toBeHidden();
  const renamed = page.getByRole("dialog", { name: "Car phone" });
  // Off keeps it on the list, with its picks; nothing else shows until it's on again.
  await renamed.getByRole("switch", { name: "Alerts" }).click();
  await expect(renamed.getByRole("switch", { name: "Head out" })).toHaveCount(0);
  await expect.poll(() => row("https://push.test/phone")).toMatchObject({ alerts_on: false, name: "Car phone", alerts: { flightAir: false, notPaid: true } });
  await renamed.getByRole("button", { name: "Back" }).click();
  await expect(alerts.getByRole("button", { name: /^Car phone/ })).toContainText("Off");
  // The iPad comes off the list, and the phone stays.
  await alerts.getByRole("button", { name: /^iPad/ }).click();
  await page.getByRole("dialog", { name: "iPad", exact: true }).getByRole("button", { name: "Remove iPad" }).click();
  await expect(alerts.getByRole("button", { name: /^iPad/ })).toHaveCount(0);
  await expect(alerts.getByRole("button", { name: /^Car phone/ })).toBeVisible();
  expect(ledger.tables.fl2_push_subscriptions).toHaveLength(1);

  // Timing, for every ride: one already planned leaves by the new time too.
  await choose(alerts, "Alert me", "10 min before leaving");
  await expect.poll(() => ledger.writes.some(write => write.table === "calc_configs" && JSON.stringify(write.row).includes("\"alertLeadMinutes\":10"))).toBe(true);
  await choose(alerts, "Airport", "30 min after landing");
  await expect.poll(() => ledger.writes.some(write => write.table === "calc_configs" && JSON.stringify(write.row).includes("\"curbMinutes\":30"))).toBe(true);
  await choose(alerts, "Arrive", "15 min early");
  await expect(alerts.getByRole("button", { name: "Arrive, 15 min early" })).toBeVisible();
  await expect.poll(() => (ledger.tables.fl2_rides?.[0] as { leave_at: string }).leave_at).toBe("2026-12-29T13:15:00.000Z");
  await alerts.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Rides and runs" }).click();
  await expect(page.getByRole("dialog", { name: "Rides and runs" }).getByText("Head-out alerts")).toHaveCount(0);
});

test("a ride has its own alert, or none", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-28T17:30:00Z"));
  const ledger = emptyLedger();
  ledger.tables.fl2_rides = [{
    id: "r1", ride_date: "2027-01-05", first_stop_at: "2027-01-05T14:00:00Z", start_place: "Home", stops: ["Crown Heights, Brooklyn"], end_place: "Newark Airport", customer: null, fare: 120,
    status: "upcoming", job_id: null, leave_at: "2027-01-05T13:20:00Z", legs: [{ minutes: 30, miles: 6 }, { minutes: 45, miles: 18 }], tolls: null, traffic: false, timed_at: "2026-12-28T17:00:00Z", alerted_at: null,
  }];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/routes");
  await page.getByRole("button", { name: /Home → Newark Airport/ }).click();
  const sheet = page.getByRole("dialog", { name: "Ride" });
  // As Settings has it, until it's changed.
  await sheet.getByRole("button", { name: "Alert, At leave time" }).click();
  await page.getByRole("menuitemradio", { name: "15 min before leaving" }).click();
  await expect(sheet.getByRole("button", { name: "Alert, 15 min before leaving" })).toBeVisible();
  expect(ledger.writes.filter(write => write.table === "fl2_rides").at(-1)?.row).toEqual({ alert_minutes: 15, alerted_at: null });
  await choose(sheet, "Alert", "Off");
  await expect(sheet.getByRole("button", { name: "Alert, Off" })).toBeVisible();
  expect(ledger.writes.filter(write => write.table === "fl2_rides").at(-1)?.row).toEqual({ alert_minutes: -1 });
});

/** The texts in a sheet's rows that run onto a second line. The test browser's letters are wider than an iPhone's. */
const broken = (sheet: Locator) => sheet.evaluate(element => {
  const found: string[] = [];
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode;
    if (!text.textContent?.trim() || text.parentElement?.closest("[popover]:not(:popover-open)")) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    if (new Set([...range.getClientRects()].map(box => Math.round(box.top))).size > 1) found.push(text.textContent);
  }
  return found;
});

test.describe("alerts, line by line", () => {
  test.use({ glass: true });
  test("no name or value on an alerts screen breaks onto a second line", async ({ page }) => {
    test.setTimeout(90_000);
    await page.clock.setFixedTime(new Date("2026-12-28T17:30:00Z"));
    const ledger = emptyLedger();
    ledger.tables.fl2_push_subscriptions = [device("https://push.test/phone"), device("https://push.test/ipad", { model: "iPad", seen_at: "2026-12-25T15:00:00Z" })];
    ledger.tables.fl2_rides = [{
      id: "r1", ride_date: "2027-01-05", first_stop_at: "2027-01-05T14:00:00Z", start_place: "Home", stops: ["Crown Heights, Brooklyn"], end_place: "Newark Airport", customer: null, fare: 120,
      status: "upcoming", job_id: null, leave_at: "2027-01-05T13:20:00Z", legs: [{ minutes: 30, miles: 6 }, { minutes: 45, miles: 18 }], tolls: null, traffic: false, timed_at: "2026-12-28T17:00:00Z", alerted_at: null,
    }];
    await mockDatabase(page, new Map(), ledger);
    await signInAsOwner(page);
    await phone(page, { signedUp: "https://push.test/phone" });
    await alertSender(page, () => 1);
    const frosted = (sheet: Locator) => expect(sheet.locator(".sheet-glass")).toHaveAttribute("data-glass-ready", /.*/, { timeout: 20_000 });
    await page.goto("/settings");
    await page.getByRole("button", { name: "Alerts" }).click();
    const alerts = page.getByRole("dialog", { name: "Alerts" });
    await expect(alerts.getByRole("button", { name: /This phone/ })).toBeVisible();
    // The first glass a browser draws takes CI seconds, and holds the slide up meanwhile.
    await frosted(alerts);
    await landed(alerts);
    await page.screenshot(review("98a-alerts"));
    const size = page.viewportSize() ?? { width: 393, height: 659 };
    /** One line a row: a row on two lines is taller than one of 44 pt. */
    const tall = () => alerts.getByRole("button", { name: /^(Alert me|Arrive|Airport), / }).evaluateAll(rows => rows.filter(row => row.getBoundingClientRect().height > 46).map(row => row.textContent));
    for (const [lead, arrive, curb] of [["At leave time", "On time", "20 min after landing"], ["60 min before leaving", "60 min early", "60 min after landing"], ["30 min before leaving", "45 min early", "45 min after landing"]] as const) {
      if (lead !== "At leave time") {
        await choose(alerts, "Alert me", lead);
        await choose(alerts, "Arrive", arrive);
        await choose(alerts, "Airport", curb);
      }
      await expect(alerts.getByRole("button", { name: "Airport, " + curb })).toBeVisible();
      for (const width of [size.width, 375, 320]) {
        await page.setViewportSize({ width, height: size.height });
        expect(await broken(alerts), lead + " at " + width).toEqual([]);
        if (width >= 375) expect(await tall(), lead + " at " + width).toEqual([]);
      }
      await page.setViewportSize(size);
    }
    await alerts.getByRole("button", { name: /This phone/ }).click();
    const sheet = page.getByRole("dialog", { name: "iPhone", exact: true });
    await landed(sheet);
    await frosted(sheet);
    await page.screenshot(review("98b-alerts-phone"));
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: size.height });
      expect(await broken(sheet), "iPhone at " + width).toEqual([]);
    }
    await page.setViewportSize(size);

    await page.goto("/routes");
    await page.getByRole("button", { name: /Home → Newark Airport/ }).click();
    const ride = page.getByRole("dialog", { name: "Ride" });
    await landed(ride);
    await frosted(ride);
    await ride.getByRole("button", { name: /^Alert, / }).click();
    const menu = page.getByRole("menu", { name: "Alert" });
    await expect(menu).toBeVisible();
    await landed(menu);
    await page.screenshot(review("98c-ride-alert"));
    await page.keyboard.press("Escape");
    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: size.height });
      const row = ride.getByRole("button", { name: /^Alert, / });
      await row.click();
      expect(await broken(menu), "Alert's choices at " + width).toEqual([]);
      await page.getByRole("menuitemradio", { name: width === 375 ? "30 min before leaving" : "15 min before leaving" }).click();
      await expect(row).toContainText("before leaving");
      expect(await broken(row), "Alert at " + width).toEqual([]);
    }
  });
});

test("an airport pickup carries its flight, and Routes shows where the flight stands", async ({ page }) => {
  // 11:20 PM in New York on the 19th.
  await page.clock.setFixedTime(new Date("2026-12-20T04:20:00Z"));
  const ledger = emptyLedger();
  const ride = (id: string, more: Record<string, unknown>) => ({
    id, ride_date: "2026-12-20", start_place: "Starting point not set", end_place: "Crown Heights, Brooklyn, NY", customer: null, status: "upcoming", job_id: null,
    legs: [{ minutes: 25, miles: 11 }, { minutes: 20, miles: 8 }], tolls: null, traffic: false, flight_state: null, flight_departs_at: null, ...more,
  });
  ledger.tables.fl2_rides = [
    ride("air", { first_stop_at: "2026-12-20T05:45:00Z", stops: ["LaGuardia Airport, Terminal B"], fare: 85, leave_at: "2026-12-20T05:30:00Z", flight: "DL 402",
      flight_departs_at: "2026-12-20T03:30:00Z",
      flight_state: { phase: "air", airport: "LGA", airportName: "LaGuardia", origin: "ATL", miles: 84, totalMiles: 760, eta: "2026-12-20T05:22:00Z", sent: ["air"],
        hold: { label: "Flights to LaGuardia held", detail: "~45 min" }, originDelay: null } }),
    ride("gate", { first_stop_at: "2026-12-20T06:30:00Z", stops: ["JFK Terminal 8"], fare: 95, leave_at: "2026-12-20T05:55:00Z", flight: "B6 616",
      flight_departs_at: "2026-12-20T03:55:00Z",
      flight_state: { phase: "gate", airport: "JFK", airportName: "JFK", origin: "MCO", late: 25, sent: ["late"], hold: null,
        originDelay: { label: "MCO departures", detail: "31-45 min late" } } }),
    ride("later", { first_stop_at: "2026-12-20T13:10:00Z", stops: ["Newark Liberty International Airport"], fare: 120, leave_at: "2026-12-20T12:20:00Z", flight: "UA 512",
      flight_departs_at: "2026-12-20T10:05:00Z" }),
  ];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/functions/v1/ride-alerts", route => route.fulfill({ json: {} }));
  await page.goto("/routes");
  const air = page.getByRole("region").filter({ hasText: "DL 402 in the air" }).or(page.locator("section", { hasText: "DL 402 in the air" }));
  await expect(air.first()).toContainText("84 mi out");
  await expect(air.first()).toContainText("12:22");
  await expect(page.locator("section", { hasText: "B6 616 at the gate in MCO" })).toContainText("25 min late");
  await expect(page.getByText("Flights to LaGuardia held")).toBeVisible();
  await expect(page.getByText("MCO departures")).toBeVisible();
  // Not yet due out: a plain row with the flight on its line.
  await expect(page.getByRole("button", { name: /Starting point not set → Crown Heights.*UA 512/ })).toBeVisible();
  await expect(page.getByText("Flight data: adsb.lol (ODbL)")).toBeVisible();
  await page.screenshot(review("97a-routes-flights"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ ...review("97a-routes-flights"), path: "test-results/screens/review/dark-97a-routes-flights.jpg" });
  await page.emulateMedia({ colorScheme: "light" });

  // The flight is entered on the ride: one row, opening a drawer with its number, day and time.
  await page.getByRole("button", { name: /Starting point not set → Crown Heights.*UA 512/ }).click();
  const sheet = page.getByRole("dialog", { name: "Ride" });
  await expect(sheet.getByRole("button", { name: /^Flight/ })).toContainText("UA 512 · 5:05 AM");
  await sheet.getByRole("button", { name: /^Flight/ }).click();
  const drawer = page.getByRole("dialog", { name: "Flight", exact: true });
  await drawer.getByLabel("Number").fill("dl0402");
  await drawer.getByLabel("Date").fill("2026-12-19");
  await drawer.getByLabel("Departs").fill("22:30");
  // The drawer has finished sliding up before its picture.
  await expect.poll(() => drawer.evaluate(element => element.getAnimations().length)).toBe(0);
  await page.screenshot(review("97b-flight-drawer"));
  await drawer.getByRole("button", { name: "Done" }).click();
  await expect(drawer).toBeHidden();
  await expect(sheet.getByRole("button", { name: /^Flight/ })).toContainText("DL 402 · 10:30 PM");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  const saved = ledger.writes.find(write => write.table === "fl2_rides" && write.method === "PATCH")?.row as Record<string, unknown>;
  expect(saved).toMatchObject({ flight: "DL 402", flight_departs_at: "2026-12-20T03:30:00.000Z" });
});

test("alerts turn on from the switch: the phone is signed up and saved, and a failure shows by the switch", async ({ page }) => {
  const ledger = emptyLedger();
  ledger.tables.fl2_push_subscriptions = [];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  // A sign-up left over from an older key.
  await phone(page, { signedUp: "https://push.test/old", oldKey: true });
  let sent = 0;
  const calls = await alertSender(page, () => sent);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Alerts" }).click();
  const list = page.getByRole("dialog", { name: "Alerts" });
  await expect(list.getByRole("button", { name: /This phone/ })).toContainText("Off");
  await list.getByRole("button", { name: /This phone/ }).click();
  const sheet = page.getByRole("dialog", { name: "iPhone", exact: true });
  const alerts = sheet.getByRole("switch", { name: "Alerts" });
  await expect(alerts).not.toBeChecked();
  // The first alert doesn't go out: the switch goes back off, and says why under it.
  await alerts.click();
  await expect(sheet.getByRole("alert")).toHaveText("The first alert didn’t send. Try again");
  await expect(alerts).not.toBeChecked();
  expect(ledger.tables.fl2_push_subscriptions).toHaveLength(0);
  await landed(sheet);
  await page.screenshot(review("99a-alerts-problem"));
  sent = 1;
  await alerts.click();
  await expect.poll(() => calls.at(-1)).toEqual({ kind: "on", endpoint: "https://push.test/new" });
  await expect(alerts).toBeChecked();
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  await expect(sheet.getByRole("switch", { name: "Head out" })).toBeChecked();
  expect(ledger.writes.filter(write => write.table === "fl2_push_subscriptions" && write.method === "POST").at(-1)?.row)
    .toMatchObject({ endpoint: "https://push.test/new", p256dh: "p256", auth: "auth", model: "iPhone", alerts_on: true });
});

test("a ride says when its leave time is rough or from Home, and when it has none", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-20T04:20:00Z"));
  const ledger = emptyLedger();
  const ride = (id: string, more: Record<string, unknown>) => ({
    id, ride_date: "2026-12-20", start_place: "Starting point not set", customer: null, fare: 90, status: "upcoming", job_id: null, tolls: null, traffic: false,
    flight: null, flight_state: null, flight_departs_at: null, timed_at: "2026-12-20T04:00:00Z", ...more,
  });
  ledger.tables.fl2_rides = [
    ride("home", { first_stop_at: "2026-12-20T05:45:00Z", stops: ["LaGuardia Airport"], end_place: "Crown Heights, Brooklyn, NY", leave_at: "2026-12-20T05:20:00Z",
      legs: [{ minutes: 25, miles: 9, from: "Home" }, { minutes: 20, miles: 11 }] }),
    // The end wasn't found, so only the drive to the first stop is kept, and no whole drive is shown.
    ride("rough", { start_place: "94 Example Ave", first_stop_at: "2026-12-20T15:00:00Z", stops: ["Monsey, NY"], end_place: "Somewhere", leave_at: "2026-12-20T14:00:00Z",
      legs: [{ minutes: 60, miles: 40, about: true }] }),
    ride("lost", { first_stop_at: "2026-12-20T18:00:00Z", stops: ["Qwerty"], end_place: "Monsey, NY", leave_at: null, legs: null }),
  ];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/functions/v1/ride-alerts", route => route.fulfill({ json: {} }));
  await page.goto("/routes");
  await expect(page.getByRole("button", { name: /Crown Heights/ })).toContainText("Leave 12:20 AM from Home · First stop 12:45 AM");
  await expect(page.getByRole("button", { name: /Somewhere/ })).toContainText("Leave ~9:00 AM · First stop 10:00 AM");
  await expect(page.getByRole("button", { name: /→ Monsey, NY/ })).toContainText("No leave time · First stop 1:00 PM");
  await page.screenshot(review("99b-leave-times"));
  await page.getByRole("button", { name: /Somewhere/ }).click();
  const sheet = page.getByRole("dialog", { name: "Ride" });
  await expect(sheet.getByText("~9:00 AM")).toBeVisible();
  await expect(sheet.getByText("Driving")).toHaveCount(0);
});
