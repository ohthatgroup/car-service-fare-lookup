import { describe, expect, it } from "vitest";
import { actualsArgs, dayCostRow, JobRow } from "../../src/features/ledger";

const rental = { id: "r1", starts_on: "2026-11-01", ends_before: "2026-12-01", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: null, repayment_required: true };
const job = JobRow.parse({ id: "j1", business_date: "2026-11-26", pickup: "A", destination: "B", status: "completed", review_state: "confirmed", fare: 85, working_minutes: 45, waiting_minutes: null, driving_minutes: 45, rental_id: null, rental_hourly_snapshot: null });

describe("fixing a logged job", () => {
  it("sends the old app's actuals call, with the rental's rate when the job has none", () => {
    expect(actualsArgs(job, { fare: 95, driving: 60.00049, waiting: 10, driveIds: ["d1", "d2"], paid: false }, [rental], "2026-11-26")).toEqual({
      p_job: "j1", p_fare: 95, p_driving: 60, p_waiting: 10, p_drives: ["d1", "d2"], p_paid_on: null,
      p_rate: 15.63, p_rental: "r1", p_expected_status: "completed",
    });
  });

  it("keeps the job's own rate and records a payment only when paid and there's a fare", () => {
    const own = { ...job, rental_id: "r0", rental_hourly_snapshot: 12.5 };
    expect(actualsArgs(own, { fare: 40, driving: 30, waiting: 0, driveIds: [], paid: true }, [rental], "2026-11-26")).toMatchObject({ p_paid_on: "2026-11-26", p_rate: 12.5, p_rental: "r0" });
    expect(actualsArgs(own, { fare: 0, driving: 30, waiting: 0, driveIds: [], paid: true }, [rental], "2026-11-26").p_paid_on).toBeNull();
  });

  it("keeps one gas-used and one other-cost amount a day, keyed by the day", () => {
    expect(dayCostRow("u1", "2026-11-26", "fuel", 18)).toEqual({ user_id: "u1", business_date: "2026-11-26", category: "other", amount: 18, review_state: "confirmed", source: "manual_day_fuel", source_key: "2026-11-26" });
    expect(dayCostRow("u1", "2026-11-26", "other", 5).source).toBe("manual_day_other");
  });
});
