import { emptyLedger, expect, mockDatabase, signInAsOwner, test } from "./fixtures";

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

test("Landing to curb is set under Flights in Rides and runs", async ({ page }) => {
  const ledger = emptyLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Rides and runs" }).click();
  const rides = page.getByRole("dialog", { name: "Rides and runs" });
  await expect(rides.getByRole("button", { name: /^Landing to curb/ })).toContainText("20 min");
  await expect.poll(() => rides.evaluate(element => element.getAnimations().length)).toBe(0);
  await page.screenshot(review("98a-rides-and-runs-flights"));
  await rides.getByRole("button", { name: /^Landing to curb/ }).click();
  const curb = page.getByRole("dialog", { name: "Flights", exact: true });
  await curb.getByLabel("Landing to curb").fill("35");
  await curb.getByRole("button", { name: "Done" }).click();
  await expect(curb).toBeHidden();
  await expect.poll(() => ledger.writes.some(write => write.table === "calc_configs" && JSON.stringify(write.row).includes("\"curbMinutes\":35"))).toBe(true);
  await expect(rides.getByRole("button", { name: /^Landing to curb/ })).toContainText("35 min");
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

test("head-out alerts turn on from the switch: the phone is signed up and saved, and a failure shows by the switch", async ({ page }) => {
  const ledger = emptyLedger();
  ledger.tables.fl2_push_subscriptions = [];
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  // A phone's push service, with a sign-up left over from an older key.
  await page.addInitScript(() => {
    let kept: unknown = null;
    const made = (key: Uint8Array, endpoint: string) => ({
      endpoint, options: { applicationServerKey: key.buffer }, toJSON: () => ({ endpoint, keys: { p256dh: "p256", auth: "auth" } }), unsubscribe: async () => { kept = null; return true; },
    });
    kept = made(new Uint8Array(65).fill(9), "https://push.test/old");
    const pushManager = {
      getSubscription: async () => kept,
      subscribe: async ({ applicationServerKey: key }: { applicationServerKey: Uint8Array }) => {
        if (kept) throw new DOMException("another key", "InvalidStateError");
        return (kept = made(key, "https://push.test/new"));
      },
    };
    const notification = { permission: "default", requestPermission: async () => (notification.permission = "granted") };
    Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
    Object.defineProperty(window, "Notification", { value: notification, configurable: true });
    Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({ pushManager }), addEventListener() {}, register: async () => ({ update: async () => undefined }) }, configurable: true });
  });
  let sent = 0;
  const calls: unknown[] = [];
  await page.route("**/functions/v1/ride-alerts", route => {
    const body = route.request().postDataJSON() as { kind: string };
    calls.push(body);
    return route.fulfill({ json: body.kind === "key" ? { key: Buffer.alloc(65, 4).toString("base64url") } : { sent } });
  });
  await page.goto("/settings");
  await page.getByRole("button", { name: "Rides and runs" }).click();
  const rides = page.getByRole("dialog", { name: "Rides and runs" });
  const alerts = rides.getByRole("switch", { name: "Head-out alerts" });
  await expect(alerts).not.toBeChecked();
  // The first alert doesn't go out: the switch goes back off, and says why under it.
  await alerts.click();
  await expect(rides.getByRole("alert")).toHaveText("The first alert didn’t send. Try again");
  await expect(alerts).not.toBeChecked();
  await expect.poll(() => rides.evaluate(element => element.getAnimations().length)).toBe(0);
  await page.screenshot(review("99a-alerts-problem"));
  sent = 1;
  await alerts.click();
  await expect.poll(() => calls.at(-1)).toEqual({ kind: "on", endpoint: "https://push.test/new" });
  await expect(alerts).toBeChecked();
  await expect(rides.getByRole("alert")).toHaveCount(0);
  expect(ledger.writes.filter(write => write.table === "fl2_push_subscriptions").at(-1)?.row).toEqual({ endpoint: "https://push.test/new", p256dh: "p256", auth: "auth" });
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
