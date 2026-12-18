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
