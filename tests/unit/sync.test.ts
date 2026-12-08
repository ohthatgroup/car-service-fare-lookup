import { describe, expect, it } from "vitest";
import { Ledger, type DriveRow, type JobRow } from "../../src/features/ledger";
import type { AximoteTrip } from "../../src/features/today/drives";
import { choiceComplete, newTrips, SYNC_DAYS, syncDates, toMatch, unclassifiedRow } from "../../src/features/today/sync";

const drive = (over: Partial<DriveRow>): DriveRow => ({
  id: "d", job_id: null, business_date: "2026-11-29", started_at: null, ended_at: null, category: "passenger", source: "aximote", source_key: null,
  origin: null, destination: null, distance_mi: 1, duration_minutes: 1, reported_fuel_cost: null, fuel_gallons: null, ...over,
});
const trip = (key: string, start: string, end: string | null, miles = 5): AximoteTrip => ({
  source_key: "api:v:" + key, started_at: start, ended_at: end, distance_mi: miles, duration_minutes: 20, fuel_gallons: 0.5, origin: "Brooklyn", destination: "Jamaica",
});
const job = (id: string, created_at: string): JobRow => ({
  id, business_date: "2026-11-30", pickup: "Borough Park", destination: "JFK", customer: null, status: "completed", review_state: "unverified",
  fare: 85, working_minutes: null, waiting_minutes: null, driving_minutes: null, rental_id: null, rental_hourly_snapshot: null,
  started_at: null, created_at, drive_ids: null,
});

describe("syncDates", () => {
  it("runs from the day of the newest saved Aximote drive through today", () => {
    const drives = [
      drive({ started_at: "2026-11-27T15:00:00Z" }),
      // 1:27 PM in New York on Sunday the 29th.
      drive({ id: "e", started_at: "2026-11-29T18:00:00Z" }),
      // A drive entered by hand doesn't move where Aximote left off.
      drive({ id: "m", source: "manual_car_trip", started_at: "2026-11-30T14:00:00Z" }),
    ];
    expect(syncDates(drives, "2026-11-30")).toEqual(["2026-11-29", "2026-11-30"]);
  });

  it("goes by the New York day, not the UTC one", () => {
    // 9 PM on the 29th in New York is the 30th in UTC.
    expect(syncDates([drive({ started_at: "2026-11-30T02:00:00Z" })], "2026-11-30")).toEqual(["2026-11-29", "2026-11-30"]);
  });

  it("is only today with no Aximote drive saved, and at most two weeks after a long gap", () => {
    expect(syncDates([], "2026-11-30")).toEqual(["2026-11-30"]);
    // A drive dated after today (a phone clock set wrong) still leaves today to look at.
    expect(syncDates([drive({ started_at: "2026-12-02T15:00:00Z" })], "2026-11-30")).toEqual(["2026-11-29", "2026-11-30"]);
    // A drive still going at midnight ends after the next day's first drive is saved: yesterday is always looked at again.
    expect(syncDates([drive({ started_at: "2026-11-30T14:00:00Z" })], "2026-11-30")).toEqual(["2026-11-29", "2026-11-30"]);
    const dates = syncDates([drive({ started_at: "2026-09-01T15:00:00Z" })], "2026-11-30");
    expect(dates).toHaveLength(SYNC_DAYS);
    expect(dates[0]).toBe("2026-11-17");
    expect(dates.at(-1)).toBe("2026-11-30");
  });
});

describe("newTrips", () => {
  it("keeps finished drives the ledger doesn't have, once each", () => {
    const trips = [
      trip("a", "2026-11-30T13:00:00Z", "2026-11-30T13:20:00Z"),
      trip("a", "2026-11-30T13:00:00Z", "2026-11-30T13:20:00Z"),
      // Already saved under its key.
      trip("b", "2026-11-30T14:00:00Z", "2026-11-30T14:30:00Z"),
      // Entered by hand within a minute of when it started.
      trip("c", "2026-11-30T15:00:00Z", "2026-11-30T15:30:00Z"),
      // Still driving: it waits until it ends, so it's saved with its whole length.
      trip("d", "2026-11-30T16:00:00Z", null),
    ];
    const drives = [drive({ source_key: "api:v:b" }), drive({ id: "m", source: "manual_car_trip", started_at: "2026-11-30T15:00:40Z" })];
    expect(newTrips(trips, drives).map(t => t.source_key)).toEqual(["api:v:a"]);
  });
});

it("saves a new drive unclassified, with no job, and its gas at the driver's price", () => {
  const row = unclassifiedRow(trip("a", "2026-11-30T13:00:00Z", "2026-11-30T13:20:00Z", 10), "2026-11-30", "u1", 3.5);
  expect(row).toMatchObject({
    user_id: "u1", business_date: "2026-11-30", source: "aximote", source_key: "api:v:a", category: "unclassified", job_id: null,
    distance_mi: 10, duration_minutes: 20, fuel_gallons: 0.5, reported_fuel_cost: 1.75, fuel_rate_gal_per_100_mi: 5,
  });
});

describe("toMatch", () => {
  const ledger = (drives: DriveRow[], jobs: JobRow[]) => Ledger.parse({ settings: {}, rentals: [], jobs, drives });
  const saved = (id: string, start: string, end: string, miles: number, over: Partial<DriveRow> = {}) =>
    drive({ id, business_date: "2026-11-30", started_at: start, ended_at: end, distance_mi: miles, category: "unclassified", source_key: "api:v:" + id, ...over });

  it("suggests the job each unclassified drive ended before: the pickup, then the passenger", () => {
    const drives = [
      saved("a", "2026-11-30T13:00:00Z", "2026-11-30T13:15:00Z", 3),
      saved("b", "2026-11-30T13:20:00Z", "2026-11-30T14:00:00Z", 18),
      saved("c", "2026-11-30T17:00:00Z", "2026-11-30T17:30:00Z", 12),
    ];
    const result = toMatch("2026-11-30", ledger(drives, [job("j1", "2026-11-30T14:01:00Z")]));
    expect(result.map(entry => [entry.drive.id, entry.suggested.jobId, entry.suggested.kind])).toEqual([
      ["a", "j1", "pickup"], ["b", "j1", "passenger"], ["c", null, null],
    ]);
    expect(result.map(entry => choiceComplete(entry.suggested))).toEqual([true, true, false]);
  });

  it("leaves out drives already matched or personal, and keeps a kind already given", () => {
    const drives = [
      saved("a", "2026-11-30T13:00:00Z", "2026-11-30T13:15:00Z", 3, { category: "passenger", job_id: "j1" }),
      saved("b", "2026-11-30T13:20:00Z", "2026-11-30T14:00:00Z", 18, { category: "personal" }),
      saved("c", "2026-11-30T15:00:00Z", "2026-11-30T15:30:00Z", 8, { category: "pickup" }),
      saved("d", "2026-11-29T15:00:00Z", "2026-11-29T15:30:00Z", 8, { business_date: "2026-11-29" }),
    ];
    const result = toMatch("2026-11-30", ledger(drives, [job("j1", "2026-11-30T14:01:00Z")]));
    expect(result.map(entry => [entry.drive.id, entry.suggested.jobId, entry.suggested.kind])).toEqual([["c", null, "pickup"]]);
  });

  it("keeps a drive added by hand with no start time, last and with no suggestion", () => {
    const drives = [
      drive({ id: "m", business_date: "2026-11-30", source: "manual_car_trip", category: "unclassified", started_at: null }),
      saved("a", "2026-11-30T13:00:00Z", "2026-11-30T13:15:00Z", 3),
    ];
    const result = toMatch("2026-11-30", ledger(drives, [job("j1", "2026-11-30T14:01:00Z")]));
    expect(result.map(entry => [entry.drive.id, entry.suggested.jobId, entry.suggested.kind])).toEqual([["a", "j1", "passenger"], ["m", null, null]]);
  });
});
