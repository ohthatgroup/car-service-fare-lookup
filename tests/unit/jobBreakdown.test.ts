// A job's cost breakdown: money paid out for it, its gas, and the car's time when counted.
import { describe, expect, test } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { jobBreakdown } from "../../src/features/today/breakdown";

// Synthetic, shaped like a paid standby job: $250 fare, 2 hr 30 waiting, two charges and parking paid out for it.
const job = {
  id: "j1", business_date: "2026-11-29", pickup: "A", destination: "B", customer: null, status: "completed", review_state: "confirmed",
  fare: 250, working_minutes: 150, waiting_minutes: 150, driving_minutes: 0, rental_id: "r1", rental_hourly_snapshot: 15.63,
  started_at: null, created_at: null, drive_ids: ["d1"],
};
const cost = (id: string, category: string, amount: number, extra: Record<string, unknown> = {}) => ({
  id, job_id: "j1", job_ids: [], business_date: "2026-11-29", category, amount, review_state: "confirmed", source: "manual", notes: null, ...extra,
});
const ledger = (more: Record<string, unknown> = {}) => Ledger.parse({
  settings: {}, rentals: [], jobs: [job], payments: [],
  drives: [{ id: "d1", job_id: null, business_date: "2026-11-29", category: "passenger", source: "aximote", source_key: null, distance_mi: 10, duration_minutes: 20, reported_fuel_cost: 3 }],
  expenses: [cost("e1", "other", 58.88), cost("e2", "other", 34.81), cost("e3", "parking", 14),
    cost("day", "other", 40, { job_id: null, source: "manual_day_fuel" })],
  ...more,
});

describe("a job's breakdown", () => {
  test("counts money out, gas and the car's time", () => {
    const result = jobBreakdown(job as never, ledger(), true);
    expect(result.costs.map(line => [line.label, line.amount])).toEqual([["Other", 58.88], ["Other", 34.81], ["Parking", 14]]);
    expect(result.gas).toBe(3);
    expect(result.carCost).toBe(39.08);
    expect(result.keep).toBe(100.23);
  });

  test("money out only leaves the car out", () => {
    const result = jobBreakdown(job as never, ledger(), false);
    expect(result.carCost).toBe(0);
    expect(result.keep).toBe(139.31);
  });

  test("receipts split across a drive replace Aximote's figure, and a shared cost counts its share", () => {
    const result = jobBreakdown(job as never, ledger({
      allocations: [{ segment_id: "d1", allocated_cost: 4.5, method: "miles" }],
      expenses: [cost("t1", "toll", 10, { job_ids: ["j1", "j2"] })],
    }), false);
    expect(result.gas).toBe(4.5);
    expect(result.costs[0]).toMatchObject({ label: "Toll", amount: 5, jobs: 2 });
    expect(result.keep).toBe(240.5);
  });
});
