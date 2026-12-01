// Gas receipts are checked against Aximote's own figure, never against gas typed for a day or split from a receipt.
import { describe, expect, it } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { dayTotals, periodLedger, periodTotals } from "../../src/features/today/totals";

// Synthetic: one job with two drives Aximote put $3.10 and $6.20 of gas on.
const ledger = (expenses: unknown[] = []) => Ledger.parse({
  settings: {}, rentals: [], purchases: [], allocations: [], payments: [], expenses,
  jobs: [{ id: "j1", business_date: "2026-11-26", pickup: "A", destination: "B", status: "completed", review_state: "confirmed", fare: 85, working_minutes: 60, drive_ids: ["d1", "d2"] }],
  drives: [
    { id: "d1", job_id: "j1", business_date: "2026-11-26", category: "pickup", source: "aximote", source_key: "api:v1:1", distance_mi: 4, duration_minutes: 15, reported_fuel_cost: 3.1 },
    { id: "d2", job_id: "j1", business_date: "2026-11-26", category: "passenger", source: "aximote", source_key: "api:v1:2", distance_mi: 18, duration_minutes: 45, reported_fuel_cost: 6.2 },
  ],
});

describe("Aximote's gas beside the receipts", () => {
  it("is Aximote's own figure for the drives", () => {
    const day = dayTotals("2026-11-26", ledger());
    expect(day.fuelCost).toBeCloseTo(9.3);
    expect(day.aximoteFuel).toBeCloseTo(9.3);
  });

  it("stays Aximote's when gas is typed for the day, which still sets the day's cost", () => {
    const typed = ledger([{ id: "e1", job_id: null, business_date: "2026-11-26", category: "other", amount: 18, review_state: "confirmed", source: "manual_day_fuel", notes: null }]);
    const day = dayTotals("2026-11-26", typed);
    expect(day.fuelCost).toBe(18);
    expect(day.aximoteFuel).toBeCloseTo(9.3);
    const period = periodTotals(periodLedger({ start: "2026-11-23", end: "2026-11-29" }, typed));
    expect(period.fuelEstimate).toBe(18);
    expect(period.aximoteFuel).toBeCloseTo(9.3);
  });
});
