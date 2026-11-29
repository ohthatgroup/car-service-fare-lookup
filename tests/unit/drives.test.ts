import { describe, expect, it } from "vitest";
import type { DriveRow, JobRow } from "../../src/features/ledger";
import { matchDrives, nyDayRange, tripFuelCost, type AximoteTrip } from "../../src/features/today/drives";

const job = (id: string, created_at: string): JobRow => ({
  id, business_date: "2026-11-26", pickup: null, destination: null, customer: null, status: "completed", review_state: "unverified",
  fare: 85, working_minutes: null, waiting_minutes: null, driving_minutes: null, rental_id: null, rental_hourly_snapshot: null,
  started_at: null, created_at, drive_ids: null,
});
const trip = (key: string, start: string, end: string, miles: number): AximoteTrip => ({
  source_key: "api:v:" + key, started_at: start, ended_at: end, distance_mi: miles, duration_minutes: 20, fuel_gallons: 1, origin: null, destination: null,
});

describe("matchDrives", () => {
  const trips = [
    trip("a", "2026-11-26T13:00:00Z", "2026-11-26T13:15:00Z", 3),
    trip("b", "2026-11-26T13:20:00Z", "2026-11-26T14:00:00Z", 18),
    trip("c", "2026-11-26T15:00:00Z", "2026-11-26T15:40:00Z", 15),
    trip("d", "2026-11-26T17:00:00Z", "2026-11-26T17:30:00Z", 12),
  ];
  const jobs = [job("j1", "2026-11-26T14:01:00Z"), job("j2", "2026-11-26T15:45:00Z")];

  it("gives each job the drives that ended before it was logged: pickup, then the passenger", () => {
    const result = matchDrives(trips, jobs, []).map(p => [p.trip.source_key, p.jobId, p.kind]);
    expect(result).toEqual([
      ["api:v:a", "j1", "pickup"],
      ["api:v:b", "j1", "passenger"],
      ["api:v:c", "j2", "passenger"],
      ["api:v:d", null, null],
    ]);
  });

  it("leaves out drives the ledger already has, by key or by start time", () => {
    const old = (over: Partial<DriveRow>): DriveRow => ({
      id: "x", job_id: null, business_date: "2026-11-26", started_at: null, category: "passenger", source: "aximote", source_key: null,
      origin: null, destination: null, distance_mi: 1, duration_minutes: 1, reported_fuel_cost: null, ended_at: null, fuel_gallons: null, ...over,
    });
    const result = matchDrives(trips, jobs, [old({ source_key: "api:v:a" }), old({ id: "y", started_at: "2026-11-26T15:00:30Z" })]);
    expect(result.filter(p => p.recorded).map(p => p.trip.source_key)).toEqual(["api:v:a", "api:v:c"]);
    expect(result.find(p => p.trip.source_key === "api:v:b")?.kind).toBe("passenger");
  });
});

it("prices Aximote's gallons at the driver's gas price", () => {
  expect(tripFuelCost(trip("a", "", "", 1), 3.5)).toBe(3.5);
  expect(tripFuelCost({ ...trip("a", "", "", 1), fuel_gallons: null }, 3.5)).toBeNull();
});

it("a day runs from New York midnight to midnight, across daylight saving changes", () => {
  for (const [date, hours] of [["2026-03-08", 23], ["2026-11-01", 25], ["2026-11-28", 24]] as const) {
    const range = nyDayRange(date);
    expect((Date.parse(range.until) - Date.parse(range.since)) / 3_600_000, date).toBe(hours);
  }
  expect(nyDayRange("2026-11-28").since).toBe("2026-11-28T05:00:00.000Z");
  expect(nyDayRange("2026-07-04").since).toBe("2026-07-04T04:00:00.000Z");
});
