import { expect, mockDatabase, period, ownerAximote, signInAsOwner, test, type Ledger } from "./fixtures";

const shot = (name: string) => ({ path: `test-results/screens/${name}.png`, fullPage: true });

/** Two jobs on Nov 26, one drive not yet linked, a payment each and a toll. All made up. */
function dayLedger(): Ledger {
  return {
    tables: {
      calc_configs: [{ config: { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6 }, updated_at: "2026-11-20T10:00:00Z" }],
      fl2_rentals: [],
      fl2_jobs: [
        { id: "j1", business_date: "2026-11-26", pickup: "Borough Park", destination: "JFK", status: "completed", review_state: "confirmed", fare: 85, working_minutes: 45, driving_minutes: 45, waiting_minutes: 0, drive_ids: ["d1"] },
        { id: "j2", business_date: "2026-11-26", pickup: "JFK", destination: "Williamsburg", status: "completed", review_state: "confirmed", fare: 60, working_minutes: 50, drive_ids: [] },
      ],
      fl2_segments: [
        { id: "d1", job_id: "j1", business_date: "2026-11-26", started_at: "2026-11-26T14:00:00Z", category: "passenger", source: "aximote", source_key: "csv:1", origin: "Brooklyn", destination: "Jamaica", distance_mi: 18.4, duration_minutes: 45 },
        { id: "d2", job_id: null, business_date: "2026-11-26", started_at: "2026-11-26T13:30:00Z", category: "pickup", source: "aximote", source_key: "csv:2", origin: "Brooklyn", destination: "Brooklyn", distance_mi: 3.1, duration_minutes: 15 },
      ],
      fl2_payments: [
        { id: "p1", job_id: "j1", received_on: "2026-11-26", amount: 85 },
        { id: "p2", job_id: "j2", received_on: "2026-11-26", amount: 60 },
      ],
      fl2_expenses: [{ id: "e1", job_id: "j1", job_ids: ["j1"], business_date: "2026-11-26", category: "toll", amount: 6.94, review_state: "confirmed", source: "manual", notes: null }],
    },
    writes: [],
  };
}

test("the owner fixes a logged job: fare, time, drives, a toll, a payment, and a job logged by mistake", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T20:00:00Z"));
  const ledger = dayLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  page.on("dialog", dialog => void dialog.accept());
  await page.goto("/dashboard");

  // 1. Open the job; Edit is its one action.
  await page.getByRole("button", { name: /^Borough Park → JFK/ }).click();
  const job = page.getByRole("dialog", { name: "Borough Park → JFK" });
  await expect(job.getByRole("region", { name: "Fare" })).toContainText("$85");
  await expect(job.getByRole("region", { name: "Fare" })).toContainText("Paid");
  // The breakdown: $85 less the $6.94 toll (no rental, so no car time to count).
  await expect(job.getByText("You keep")).toBeVisible();
  await expect(job).toContainText("$78.06");
  await page.screenshot(shot("50-job"));

  // 2. Fix the fare, add the pickup drive and some waiting; driving time follows the drives.
  await job.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit job" });
  await edit.getByLabel("Fare").fill("95");
  await edit.getByText(/Brooklyn → Brooklyn/).click();
  const driving = edit.getByRole("group", { name: "Driving" });
  await expect(driving.getByLabel("Hours")).toHaveValue("1");
  await expect(driving.getByLabel("Minutes")).toHaveValue("0");
  await edit.getByRole("group", { name: "Waiting" }).getByLabel("Minutes").fill("10");
  await expect(edit).toContainText("1 hr 10 min");
  await page.screenshot(shot("51-job-edit"));
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  const actuals = ledger.writes.find(write => write.table === "fl2_save_actuals")?.row;
  expect(actuals).toMatchObject({ p_job: "j1", p_fare: 95, p_driving: 60, p_waiting: 10, p_expected_status: "completed", p_paid_on: null });
  expect((actuals as { p_drives: string[] }).p_drives.sort()).toEqual(["d1", "d2"]);

  // 3. The toll was $7.50, and it was for both jobs.
  await job.getByRole("button", { name: /^Toll/ }).click();
  const toll = page.getByRole("dialog", { name: "Toll" });
  await toll.getByLabel("Amount").fill("7.50");
  await toll.getByText("JFK → Williamsburg").click();
  await toll.getByRole("button", { name: "Save" }).click();
  await expect(toll).toBeHidden();
  expect(ledger.writes.find(write => write.table === "fl2_expenses" && write.method === "PATCH")?.row).toEqual({ amount: 7.5, job_id: null, job_ids: ["j1", "j2"] });

  // 4. Remove the payment from its own sheet.
  await job.getByRole("button", { name: /^Payment/ }).click();
  const payment = page.getByRole("dialog", { name: "Payment" });
  await payment.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Remove payment" }).click();
  await expect(payment).toBeHidden();
  expect(ledger.writes.some(write => write.table === "fl2_payments" && write.method === "DELETE")).toBe(true);
  await job.getByRole("button", { name: "Close" }).click();

  // 5. The second job was logged by mistake: remove it from More; its payment goes with it.
  await page.getByRole("button", { name: /^JFK → Williamsburg/ }).click();
  const second = page.getByRole("dialog", { name: "JFK → Williamsburg" });
  await second.getByRole("button", { name: "More" }).click();
  await page.screenshot(shot("52-job-more"));
  await page.getByRole("menuitem", { name: "Remove job" }).click();
  await expect(second).toBeHidden();
  expect(ledger.writes.find(write => write.table === "fl2_jobs" && write.method === "PATCH")?.row).toEqual({ status: "cancelled" });

  // 6. The day's gas: enter what was actually used instead of the estimate, and an other cost.
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: "Other costs" }).click();
  const other = page.getByRole("dialog", { name: "Other costs" });
  await other.getByLabel("Amount").fill("12");
  await other.getByRole("button", { name: "Save" }).click();
  await expect(other).toBeHidden();
  expect(ledger.writes.find(write => write.table === "fl2_expenses" && write.method === "POST")?.row)
    .toMatchObject({ business_date: "2026-11-26", category: "other", amount: 12, source: "manual_day_other", source_key: "2026-11-26" });
});

test("the owner moves a saved drive to a job and adds a drive by hand", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T20:00:00Z"));
  const ledger = dayLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await ownerAximote(page, route => route.fulfill({ json: { trips: [] } }));
  await page.goto("/dashboard");

  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /^Drives from Aximote/ }).click();
  const day = page.getByRole("dialog", { name: "Thu, Nov 26" });
  // The pickup drive was saved without a job: give it to Borough Park → JFK.
  await day.getByRole("button", { name: /^Match the 8:30/ }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await match.getByRole("button", { name: "Choose" }).click();
  const drive = page.getByRole("dialog", { name: /^8:30.*drive$/ });
  await drive.getByRole("button", { name: "Borough Park → JFK" }).click();
  await page.screenshot(shot("53-drive"));
  await drive.getByRole("button", { name: "Save" }).click();
  // One drive opened on its own goes back to the day, into its job.
  await expect(match).toBeHidden();
  await expect(day.getByRole("button", { name: /^Match the/ })).toHaveCount(0);
  await expect(day.getByRole("button", { name: /^Borough Park → JFK/ })).toHaveAttribute("aria-expanded", "true");
  expect(ledger.writes.find(write => write.table === "fl2_segments" && write.method === "PATCH")?.row).toEqual({ category: "pickup", job_id: "j1" });
  const actuals = ledger.writes.find(write => write.table === "fl2_save_actuals")?.row as { p_job: string; p_drives: string[]; p_driving: number };
  expect(actuals.p_job).toBe("j1");
  expect(actuals.p_drives.sort()).toEqual(["d1", "d2"]);
  expect(actuals.p_driving).toBe(60);

  // A drive Aximote missed, entered by hand.
  await day.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Add a drive" }).click();
  const added = page.getByRole("dialog", { name: "Add a drive" });
  await added.getByLabel("Miles").fill("5");
  await added.getByRole("group", { name: "Time" }).getByLabel("Minutes").fill("12");
  await added.getByLabel("Kind").selectOption({ label: "Other work driving" });
  await added.getByRole("button", { name: "Save" }).click();
  await expect(added).toBeHidden();
  expect(ledger.writes.find(write => write.table === "fl2_segments" && write.method === "POST")?.row)
    .toMatchObject({ business_date: "2026-11-26", source: "manual_car_trip", category: "business_other", distance_mi: 5, duration_minutes: 12, job_id: null });
});

test("matching says what went wrong where it happened, and every kind chip is a 44 pt tap", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T20:00:00Z"));
  const ledger = dayLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await ownerAximote(page, route => route.fulfill({ status: 502, json: { error: "Aximote didn’t answer" } }));
  await page.goto("/dashboard");

  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /^Drives from Aximote/ }).click();
  const day = page.getByRole("dialog", { name: "Thu, Nov 26" });
  // The day has drives, and Aximote's failure still shows above them.
  await expect(day.getByRole("list", { name: "Timeline" })).toBeVisible();
  await expect(day.getByRole("alert")).toBeVisible();

  await day.getByRole("button", { name: /^Match the 8:30/ }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await match.getByRole("button", { name: "Choose" }).click();
  const drive = page.getByRole("dialog", { name: /^8:30.*drive$/ });
  // Measured once the sheet has slid up: mid-slide its boxes sit on part pixels.
  await drive.evaluate(sheet => Promise.all(sheet.getAnimations().map(slide => slide.finished)));
  for (const kind of ["Drive to pickup", "With passenger", "Waiting", "Drive back empty", "Other work driving", "Personal"]) {
    const box = await drive.getByRole("button", { name: kind, exact: true }).boundingBox();
    expect(box?.height ?? 0, kind).toBeGreaterThanOrEqual(44);
  }
  // A save that fails says so in the sheet that was saving.
  await page.route("**/rest/v1/fl2_segments**", route => route.request().method() === "PATCH"
    ? route.fulfill({ status: 500, json: { message: "The drive didn’t save" } })
    : route.fallback());
  await drive.getByRole("button", { name: "Borough Park → JFK" }).click();
  await drive.getByRole("button", { name: "Save" }).click();
  await expect(drive.getByRole("alert")).toBeVisible();
  await expect(drive).toBeVisible();
});

test("the owner closes out a day against Aximote, then checks transactions, the month, all time and rental payments", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-26T22:00:00Z"));
  const ledger = dayLedger();
  ledger.tables.fl2_reconciliations = [];
  ledger.tables.fl2_rentals = [{ id: "r1", starts_on: "2026-11-01", ends_before: "2026-12-01", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: "Test car", repayment_required: true }];
  ledger.tables.fl2_expenses?.push({ id: "e2", job_id: null, job_ids: [], business_date: "2026-11-20", category: "other", amount: 500, review_state: "confirmed", source: "rental_payment", notes: "r1" });
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  // Aximote's own record of the day: the same two drives the ledger has.
  await ownerAximote(page, route => route.fulfill({ json: { trips: [
    { source_key: "api:v1:a", started_at: "2026-11-26T13:30:00Z", ended_at: "2026-11-26T13:45:00Z", distance_mi: 3.1, duration_minutes: 15, fuel_gallons: 0.2, origin: "Brooklyn", destination: "Brooklyn" },
    { source_key: "api:v1:b", started_at: "2026-11-26T14:00:00Z", ended_at: "2026-11-26T14:45:00Z", distance_mi: 18.4, duration_minutes: 45, fuel_gallons: 1.4, origin: "Brooklyn", destination: "Jamaica" },
  ] } }));
  await page.goto("/dashboard");

  // 1. Close out: the pickup drive still needs its job, so Close day waits.
  await page.getByRole("button", { name: /^Close out/ }).click();
  const closeout = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Close day" }) });
  await expect(closeout).toContainText("To match");
  await expect(closeout).toContainText("21.5 mi");
  await expect(closeout.getByRole("button", { name: "Close day" })).toBeDisabled();
  await page.screenshot(shot("54-closeout"));
  await closeout.getByRole("button", { name: /Brooklyn → Brooklyn/ }).click();
  const drive = page.getByRole("dialog", { name: "Drive", exact: true });
  // The day's rides, nearest the drive first, in a picker of their own.
  await drive.getByRole("button", { name: /^Job/ }).click();
  await page.getByRole("dialog", { name: "Job" }).getByRole("button", { name: /^Borough Park → JFK/ }).click();
  await expect(drive.getByRole("button", { name: /^Job/ })).toContainText("Borough Park → JFK");
  await drive.getByRole("button", { name: "Save" }).click();
  await expect(drive).toBeHidden();
  await expect(closeout).not.toContainText("To match");
  // Aximote's totals come in from Aximote; the car app showing a third trip holds the day open.
  await expect(closeout.getByLabel("Trips")).toHaveValue("2");
  await expect(closeout.getByLabel("Miles")).toHaveValue("21.5");
  await closeout.getByLabel("Trips").fill("3");
  await expect(closeout.getByRole("button", { name: "Close day" })).toBeDisabled();
  await closeout.getByLabel("Trips").fill("2");
  await closeout.getByRole("button", { name: "Close day" }).click();
  await expect(closeout).toBeHidden();
  const review = ledger.writes.find(write => write.table === "fl2_reconciliations")?.row as { notes: string } | undefined;
  expect(review).toMatchObject({ business_date: "2026-11-26", state: "reviewed" });
  expect(JSON.parse(review?.notes.split("\n")[1] ?? "{}").reference).toEqual({ count: 2, miles: 21.5, minutes: 60 });
  await expect(page.getByRole("button", { name: /^Close out/ })).toContainText("Closed");

  // 2. The day's transactions: two payments and the toll.
  await page.getByRole("button", { name: /^Transactions/ }).click();
  const list = page.getByRole("dialog", { name: /Nov 26/ });
  await expect(list.getByRole("button", { name: /^Payment/ })).toHaveCount(2);
  await expect(list.getByRole("button", { name: /^Toll/ })).toContainText("−$6.94");
  await page.screenshot(shot("55-transactions"));
  await list.getByRole("button", { name: "Close" }).click();

  // 3. All time: what its jobs earned, what was paid for them and what's still owed.
  await period(page, "All time");
  await expect(page.getByRole("button", { name: /^Period/ })).toContainText("All time");
  await expect(page.getByRole("button", { name: /^Transactions/ })).toBeVisible();
  const moneyCard = page.getByRole("region", { name: "Money" });
  await expect(moneyCard).toContainText("Earned");
  await expect(moneyCard).toContainText("Owed");
  await expect(moneyCard).toContainText("$145");
  await moneyCard.evaluate(el => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: "test-results/screens/review/light-57-money-bar.jpg", type: "jpeg", quality: 80, scale: "css" });

  // 4. The rental's payments, from the rental period.
  await period(page, "Rental period");
  await expect(page.getByRole("button", { name: /^Test car, recovered \$[\d,.]+ of \$[\d,.]+, paid \$500$/ })).toBeVisible();
  await page.getByRole("button", { name: /^Test car, recovered/ }).click();
  const payments = page.getByRole("dialog", { name: "Test car" });
  await expect(payments).toContainText("$500");
  await payments.getByRole("button", { name: /Nov 20/ }).click();
  const existing = page.getByRole("dialog", { name: "Rental payment" });
  await expect(existing).toBeVisible();
  await existing.getByRole("button", { name: "Cancel" }).click();
  await expect(existing).toBeHidden();

  // 5. A new payment straight from the rental's payments, for that rental.
  await payments.getByRole("button", { name: "Add a payment" }).click();
  const adding = page.getByRole("dialog", { name: "Rental payment" });
  await adding.getByLabel("Amount").fill("200");
  await adding.getByRole("button", { name: "Save" }).click();
  await expect(adding).toBeHidden();
  await expect.poll(() => ledger.writes.find(write => write.table === "fl2_expenses" && (write.row as { amount?: number }).amount === 200)?.row)
    .toMatchObject({ source: "rental_payment", notes: "r1", amount: 200 });
});
