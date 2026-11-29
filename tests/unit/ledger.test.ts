import { describe, expect, it } from "vitest";
import { placeKey } from "../../src/features/fares";
import { Ledger, prefillFromJobs, rentalOn, todayNY, type DriveRow, type JobRow } from "../../src/features/ledger";

const keyOf = (name: string | null) => placeKey(name);
const job = (over: Partial<JobRow> = {}): JobRow => ({
  id: "j1", business_date: "2026-11-26", pickup: "Borough Park", destination: "JFK", customer: null, status: "completed",
  review_state: "confirmed", fare: 95, working_minutes: 90, waiting_minutes: null, driving_minutes: null, rental_id: null,
  rental_hourly_snapshot: null, started_at: null, created_at: null, drive_ids: null, ...over,
});
const drive = (over: Partial<DriveRow> = {}): DriveRow => ({
  id: "d1", job_id: "j1", business_date: "2026-11-26", started_at: null, category: "passenger", source: "aximote", source_key: "csv:1",
  origin: null, destination: null, distance_mi: 18.4, duration_minutes: 45, reported_fuel_cost: null, ended_at: null, fuel_gallons: null, ...over,
});

describe("prefillFromJobs", () => {
  it("takes miles and time from the last confirmed job on the route", () => {
    const older = job({ id: "j0", business_date: "2026-11-20", working_minutes: 200 });
    const result = prefillFromJobs({ from: "borough park", to: "JFK" }, [older, job()], [drive()], keyOf, true);
    expect(result).toEqual({ miles: 18.4, hours: 1.5, returnMiles: 0, returnHours: 0, jobDate: "2026-11-26" });
  });

  it("splits out the empty drive back when the trip ends outside the zones", () => {
    const drives = [drive(), drive({ id: "d2", category: "empty_return", distance_mi: 17, duration_minutes: 30 })];
    const result = prefillFromJobs({ from: "Borough Park", to: "JFK" }, [job({ working_minutes: 120 })], drives, keyOf, false);
    expect(result).toEqual({ miles: 18.4, hours: 1.5, returnMiles: 17, returnHours: 0.5, jobDate: "2026-11-26" });
  });

  it("finds drives linked by drive_ids as well as by job_id", () => {
    const result = prefillFromJobs({ from: "Borough Park", to: "JFK" }, [job({ drive_ids: ["d9"] })], [drive({ id: "d9", job_id: null })], keyOf, true);
    expect(result?.miles).toBe(18.4);
  });

  it("gives nothing for unconfirmed jobs, personal drives or drives without miles", () => {
    const route = { from: "Borough Park", to: "JFK" };
    expect(prefillFromJobs(route, [job({ review_state: "unverified" })], [drive()], keyOf, true)).toBeNull();
    expect(prefillFromJobs(route, [job()], [drive({ category: "personal" })], keyOf, true)).toBeNull();
    expect(prefillFromJobs(route, [job()], [drive({ distance_mi: null })], keyOf, true)).toBeNull();
    expect(prefillFromJobs({ from: "Borough Park", to: "LGA" }, [job()], [drive()], keyOf, true)).toBeNull();
  });

  it("won't use Aximote API timings for the drive back", () => {
    const drives = [drive(), drive({ id: "d2", category: "empty_return", source_key: "api:7" })];
    expect(prefillFromJobs({ from: "Borough Park", to: "JFK" }, [job()], drives, keyOf, false)).toBeNull();
  });
});

describe("dates", () => {
  it("uses the New York day, not the phone's", () => {
    expect(todayNY(new Date("2026-11-29T03:30:00Z"))).toBe("2026-11-28");
    expect(todayNY(new Date("2026-11-29T05:30:00Z"))).toBe("2026-11-29");
  });

  it("finds the rental period that covers a day, ends_before excluded", () => {
    const rentals = [{ id: "r1", starts_on: "2026-11-01", ends_before: "2026-12-01" }];
    expect(rentalOn(rentals, "2026-11-30")?.id).toBe("r1");
    expect(rentalOn(rentals, "2026-12-01")).toBeNull();
  });
});

describe("Ledger rows", () => {
  it("reads numbers sent as text and keeps unknown settings", () => {
    const ledger = Ledger.parse({
      settings: { gasPrice: "3.25", mpg: 12.6, somethingNew: true, operatingZones: "bad" },
      rentals: [{ id: "r1", starts_on: "2026-11-01", ends_before: "2026-12-01", fixed_cost: "2500", planned_hours: "160", hourly_goal: "40", vehicle_name: null, repayment_required: true }],
      jobs: [{ id: "j1", business_date: "2026-11-26", pickup: null, destination: "JFK", status: "completed", review_state: "confirmed", fare: "95", working_minutes: null, drive_ids: null }],
      drives: [],
    });
    expect(ledger.settings.gasPrice).toBe(3.25);
    expect(ledger.settings.operatingZones).toBeUndefined();
    expect((ledger.settings as Record<string, unknown>).somethingNew).toBe(true);
    expect(ledger.rentals[0]?.fixed_cost).toBe(2500);
    expect(ledger.jobs[0]?.fare).toBe(95);
    expect(ledger.jobs[0]?.drive_ids).toBeNull();
  });
});
