// The car counted by the day: the rental's cost spread over every day it runs, worked or not.
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { Ledger, onWorkDays, withPending, type JobRow, type OutboxEntry, type RentalRow } from "../../src/features/ledger";
import { calcRates, rentalDailyRate, rentalDays, rentalRecoveryRate } from "../../src/features/pricing";
import { carCostByDay, dateOffset, dayTotals, jobCarRate, periodLedger, periodTotals, rentalTotals } from "../../src/features/today/totals";

// Synthetic: four weeks at $2,500, Sunday Nov 23 up to Sunday Dec 21.
const rental: RentalRow = { id: "r1", starts_on: "2026-11-23", ends_before: "2026-12-21", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: null, repayment_required: true };

describe("a rental by the day", () => {
  test("costs its price over the days it runs", () => {
    expect(rentalDays(rental)).toBe(28);
    expect(rentalDailyRate(rental)).toBe(89.29);
  });

  test("a whole week is the week's share, worked or not", () => {
    expect(carCostByDay("2026-11-23", "2026-11-29", [rental], "2026-12-25")).toBe(625);
  });

  test("a week in progress counts the days up to today", () => {
    expect(carCostByDay("2026-11-28", "2026-12-04", [rental], "2026-11-29")).toBe(178.57);
  });

  test("days outside the rental cost nothing, and no range means every rental day so far", () => {
    expect(carCostByDay("2026-11-20", "2026-11-22", [rental], "2026-12-25")).toBe(0);
    expect(carCostByDay(null, null, [rental], "2026-12-25")).toBe(2500);
  });
});

describe("Today with the car by the day", () => {
  // Well after the rental, so every day in it has passed.
  beforeAll(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T17:00:00Z"));
  });
  afterAll(() => vi.useRealTimers());
  const ledger = (carRecovery: "hour" | "day") => Ledger.parse({
    settings: { carRecovery }, rentals: [rental],
    jobs: [{ id: "j1", business_date: "2026-11-24", pickup: "A", destination: "B", status: "completed", review_state: "confirmed", fare: 150, working_minutes: 120 }],
    drives: [], expenses: [], purchases: [], allocations: [], payments: [],
  });

  test("a day takes off the day's share, not the hours worked", () => {
    const byHour = dayTotals("2026-11-24", ledger("hour"));
    const byDay = dayTotals("2026-11-24", ledger("day"));
    expect(byHour.carCost).toBeCloseTo(2 * 15.63, 2);
    expect(byDay.carCost).toBe(89.29);
    expect(byDay.takeHome).toBeCloseTo(150 - 89.29, 2);
  });

  test("a past week takes off the whole week's share, though only one day was worked", () => {
    const totals = periodTotals(periodLedger({ start: "2026-11-22", end: "2026-11-28" }, ledger("day")));
    // Nov 23 to 28: six rental days of the week.
    expect(totals.carCost).toBe(535.71);
    expect(totals.takeHome).toBeCloseTo(150 - 535.71, 2);
  });
});

describe("a rental by the hour, past its planned hours", () => {
  // 20 days of 9 hours: 180 hours against the 160 planned. Some jobs carry the old planned rate stamped on them.
  const days = Array.from({ length: 20 }, (_, i) => dateOffset("2026-11-23", i));
  const jobs = days.map((date, i) => ({
    id: "j" + i, business_date: date, pickup: "A", destination: "B", status: "completed", review_state: "confirmed", fare: 500, working_minutes: 540,
    rental_hourly_snapshot: i % 2 ? 15.63 : null,
  }));
  const ledger = onWorkDays(Ledger.parse({ settings: { carRecovery: "hour" }, rentals: [rental], jobs, drives: [], expenses: [], purchases: [], allocations: [], payments: [] }));

  test("the hourly rate becomes the price over the hours worked", () => {
    expect(ledger.rentals[0]?.worked_hours).toBe(180);
    expect(rentalRecoveryRate(ledger.rentals[0] as RentalRow)).toBeCloseTo(2500 / 180, 3);
    expect(jobCarRate(ledger.jobs[1] as JobRow, ledger.rentals)).toBeCloseTo(2500 / 180, 3);
  });

  test("the whole rental charges the car's price, not more", () => {
    const totals = rentalTotals(rental, ledger, "2026-12-25");
    expect(totals.carCost).toBeCloseTo(2500, 0);
    expect(Math.round(totals.carCost * 100) / 100).toBe(2500);
  });

  test("earlier days get the same lower rate", () => {
    expect(dayTotals("2026-11-23", ledger).carCost).toBeCloseTo(9 * (2500 / 180), 2);
  });

  test("under the planned hours, the rate stays the planned one", () => {
    const few = onWorkDays(Ledger.parse({ settings: {}, rentals: [rental], jobs: jobs.slice(0, 5), drives: [], expenses: [], purchases: [], allocations: [], payments: [] }));
    expect(few.rentals[0]?.worked_hours).toBe(45);
    expect(rentalRecoveryRate(few.rentals[0] as RentalRow)).toBe(15.63);
    expect(calcRates({}, few.rentals[0]).vehiclePerHr).toBe(15.63);
  });

  test("a job waiting to send counts toward the hours", () => {
    const entry = { writes: [{ table: "fl2_jobs", row: { id: "new", business_date: "2026-12-14", status: "completed", working_minutes: 600, fare: 100 } }] } as unknown as OutboxEntry;
    expect(withPending(ledger, [entry]).rentals[0]?.worked_hours).toBe(190);
  });

  test("a job outside every rental keeps the rate stamped on it", () => {
    expect(jobCarRate({ ...(ledger.jobs[1] as JobRow), business_date: "2027-01-05" }, ledger.rentals)).toBe(15.63);
  });
});
