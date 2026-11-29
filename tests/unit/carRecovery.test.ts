// The car counted by the day: the rental's cost spread over every day it runs, worked or not.
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { Ledger, type RentalRow } from "../../src/features/ledger";
import { rentalDailyRate, rentalDays } from "../../src/features/pricing";
import { carCostByDay, dayTotals, periodLedger, periodTotals } from "../../src/features/today/totals";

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
