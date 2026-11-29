// Take-home must add up as it did in the old app. tests/fixtures/legacy-ledger.json holds the old app's own
// answers for tests/fixtures/ledger.json (see generate-legacy-ledger.cjs).
import { describe, expect, test } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { dayTotals, periodLedger, periodTotals, rentalReadyToPay, unpaidJobs, workWeekDates } from "../../src/features/today/totals";
import fixture from "../fixtures/ledger.json";
import legacy from "../fixtures/legacy-ledger.json";

const ledger = Ledger.parse({ settings: {}, rentals: fixture.rentals, jobs: fixture.jobs, drives: fixture.segments, expenses: fixture.expenses,
  purchases: fixture.purchases, allocations: fixture.allocations, payments: fixture.payments });
const ids = (rows: { id: string }[]) => rows.map(row => row.id).sort();
const close = (value: number | null) => (value == null ? null : Math.round(value * 1e6) / 1e6);

describe("a day adds up as in the old app", () => {
  test.each(legacy.days.map(day => [day.date, day.result] as const))("%s", (date, old) => {
    const day = dayTotals(date, ledger);
    expect({
      jobs: ids(day.jobs), drives: ids(day.drives), expenses: ids(day.expenses), fuelCost: close(day.fuelCost), fuelConfirmed: day.fuelConfirmed,
      operatingCost: close(day.operatingCost), gross: day.gross, hours: close(day.hours), completeTime: day.completeTime, completeFare: day.completeFare,
      rentalKnown: day.rentalKnown, recordedWork: day.recordedWork, rent: close(day.carCost), miles: close(day.miles),
    }).toEqual({ ...old, fuelCost: close(old.fuelCost), operatingCost: close(old.operatingCost), hours: close(old.hours), rent: close(old.rent), miles: close(old.miles) });
    // The one deliberate change: take-home is always given.
    expect(close(day.takeHome)).toBe(close(old.gross - old.operatingCost - old.rent));
  });
});

/** The old app left out what it couldn't place in the week; the new one counts it by date. Taking those rows back out gives the old answer. */
function asTheOldAppDid(selected: ReturnType<typeof periodLedger>): ReturnType<typeof periodLedger> {
  const out = selected.uncertainIds;
  const jobs = selected.ledger.jobs.filter(row => !out.has(row.id));
  const kept = new Set(jobs.map(row => row.id));
  return { ...selected, ledger: { ...selected.ledger, jobs,
    drives: selected.ledger.drives.filter(row => !out.has(row.id) && (!row.job_id || kept.has(row.job_id))),
    expenses: selected.ledger.expenses.filter(row => !row.job_id || kept.has(row.job_id)) } };
}

describe("a period adds up as in the old app", () => {
  test.each(legacy.periods.map(p => [p.name, p] as const))("%s", (_, { period, result: old }) => {
    const selected = asTheOldAppDid(periodLedger(period, ledger));
    const totals = periodTotals(selected);
    expect({
      jobs: ids(totals.jobs), gross: totals.gross, hours: close(totals.hours), completeTime: totals.completeTime, completeFare: totals.completeFare,
      operating: close(totals.operating), rentalCost: totals.rentalKnown ? close(totals.carCost) : null, uncertain: selected.uncertain,
      purchases: ids(selected.ledger.purchases), drives: ids(selected.ledger.drives), expenses: ids(selected.ledger.expenses),
    }).toEqual({ ...old, hours: close(old.hours), operating: close(old.operating), rentalCost: close(old.rentalCost) });
  });
});

test("cash ready for the rental matches the old app", () => {
  const rental = ledger.rentals.find(row => row.id === "r1");
  if (!rental) throw new Error("fixture rental missing");
  for (const { cutoff, paid, result } of legacy.ready) {
    expect(close(paid == null ? rentalReadyToPay(rental, cutoff, ledger) : rentalReadyToPay(rental, cutoff, ledger, paid)), cutoff + " " + paid).toBe(close(result));
  }
});

test("money to collect matches the old app", () => {
  expect(unpaidJobs(ledger.jobs, ledger).map(entry => ({ job: entry.job.id, due: entry.due }))).toEqual(legacy.unpaid);
});

test("the work week runs Saturday to Friday", () => {
  for (const { date, result } of legacy.weeks) expect(workWeekDates(date), date).toEqual(result);
});

describe("a job on the week's edge with no start time", () => {
  const week = { start: "2026-11-21", end: "2026-11-27", opens: Date.parse("2026-11-21T22:30:00Z"), closes: Date.parse("2026-11-27T21:11:00Z") };
  const job = { id: "edge", business_date: "2026-11-27", pickup: "A", destination: "B", customer: null, status: "completed", review_state: "confirmed",
    fare: 90, working_minutes: 60, waiting_minutes: null, driving_minutes: null, rental_id: null, rental_hourly_snapshot: null, started_at: null, drive_ids: null };
  const only = (created_at: string | null) => Ledger.parse({ settings: {}, rentals: [], jobs: [{ ...job, created_at }], drives: [], expenses: [], purchases: [], allocations: [], payments: [] });

  test("counts when it was logged that day, before the week closed", () => {
    const selected = periodLedger(week, only("2026-11-27T18:05:00Z"));
    expect(ids(selected.ledger.jobs)).toEqual(["edge"]);
    expect(selected.uncertain).toBe(0);
  });

  test("counts by its date and marks the week as an estimate when it was logged on another day", () => {
    const selected = periodLedger(week, only("2026-11-29T15:00:00Z"));
    expect(ids(selected.ledger.jobs)).toEqual(["edge"]);
    expect(selected.uncertain).toBe(1);
    const totals = periodTotals(selected);
    expect(totals.gross).toBe(90);
    expect(totals.missing).toContain("times");
  });

  test("the fixture's week counts the two rows the old app left out", () => {
    const zmanim = legacy.periods.find(p => p.name === "week with zmanim");
    if (!zmanim) throw new Error("fixture period missing");
    const selected = periodLedger(zmanim.period, ledger);
    expect(selected.uncertain).toBe(2);
    expect(periodTotals(selected).missing).toContain("times");
  });
});
