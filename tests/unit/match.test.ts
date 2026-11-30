import { describe, expect, it } from "vitest";
import { Ledger, type DriveRow, type JobRow } from "../../src/features/ledger";
import { dayIsOver, dayTimeline } from "../../src/features/today/match";

const drive = (id: string, over: Partial<DriveRow> = {}): DriveRow => ({
  id, job_id: null, business_date: "2026-11-30", started_at: null, ended_at: null, category: "unclassified", source: "aximote", source_key: "api:v:" + id,
  origin: null, destination: null, distance_mi: 5, duration_minutes: 20, reported_fuel_cost: null, fuel_gallons: null, ...over,
});
const job = (id: string, over: Partial<JobRow> = {}): JobRow => ({
  id, business_date: "2026-11-30", pickup: "Borough Park", destination: "JFK", customer: null, status: "completed", review_state: "confirmed",
  fare: 85, working_minutes: 60, waiting_minutes: null, driving_minutes: null, rental_id: null, rental_hourly_snapshot: null,
  started_at: null, created_at: null, drive_ids: null, ...over,
});
const ledger = (drives: DriveRow[], jobs: JobRow[]) => Ledger.parse({ settings: {}, rentals: [], jobs, drives });
const shape = (date: string, l: Ledger) => dayTimeline(date, l).map(item =>
  item.kind === "job" ? ["job", item.job.id, item.at, item.drives.map(d => d.id)] : ["drive", item.drive.id, item.at, item.toMatch]);

describe("dayTimeline", () => {
  it("puts the day in time order: jobs with their drives folded in, drives on no job where they happened", () => {
    const drives = [
      drive("pickup", { started_at: "2026-11-30T13:00:00Z", category: "pickup", job_id: "j1" }),
      drive("ride", { started_at: "2026-11-30T13:20:00Z", category: "passenger", job_id: "j1" }),
      drive("later", { started_at: "2026-11-30T17:00:00Z" }),
      drive("errand", { started_at: "2026-11-30T15:00:00Z", category: "personal" }),
    ];
    const jobs = [job("j2", { started_at: "2026-11-30T16:00:00Z" }), job("j1", { created_at: "2026-11-30T14:01:00Z" })];
    expect(shape("2026-11-30", ledger(drives, jobs))).toEqual([
      // j1 has no start time of its own, so it sits at its first drive.
      ["job", "j1", "2026-11-30T13:00:00Z", ["pickup", "ride"]],
      ["drive", "errand", "2026-11-30T15:00:00Z", false],
      ["job", "j2", "2026-11-30T16:00:00Z", []],
      ["drive", "later", "2026-11-30T17:00:00Z", true],
    ]);
  });

  it("puts what has no time last, and leaves out cancelled jobs and other days", () => {
    const drives = [drive("hand", { source: "manual_car_trip" }), drive("early", { started_at: "2026-11-30T12:00:00Z" }), drive("other", { business_date: "2026-11-29", started_at: "2026-11-29T12:00:00Z" })];
    const jobs = [job("j1", { created_at: "2026-11-30T18:00:00Z" }), job("gone", { status: "cancelled", started_at: "2026-11-30T09:00:00Z" }), job("open")];
    expect(shape("2026-11-30", ledger(drives, jobs))).toEqual([
      ["drive", "early", "2026-11-30T12:00:00Z", true],
      ["job", "j1", "2026-11-30T18:00:00Z", []],
      ["job", "open", null, []],
      ["drive", "hand", null, true],
    ]);
  });

  it("keeps a drive on its job by the job's own list when it has one", () => {
    const drives = [drive("a", { started_at: "2026-11-30T13:00:00Z", category: "passenger" })];
    expect(shape("2026-11-30", ledger(drives, [job("j1", { drive_ids: ["a"] })]))).toEqual([["job", "j1", "2026-11-30T13:00:00Z", ["a"]]]);
  });
});

describe("shortHours", () => {
  it("writes hours and minutes the short way", async () => {
    const { shortHours } = await import("../../src/features/today/format");
    expect([2.25, 0.25, 1, 0].map(shortHours)).toEqual(["2h 15m", "15m", "1h", "0m"]);
  });
});

describe("dayIsOver", () => {
  const at = (iso: string) => new Date(iso);
  it("counts an earlier day as over, and a later one as not", () => {
    expect(dayIsOver("2026-11-29", ledger([], []), at("2026-11-30T15:00:00Z"))).toBe(true);
    expect(dayIsOver("2026-12-01", ledger([], []), at("2026-11-30T15:00:00Z"))).toBe(false);
  });
  it("counts today as over from 8 PM in New York, unless a job is still scheduled", () => {
    // 7:59 PM and 8:00 PM in New York on the 30th.
    expect(dayIsOver("2026-11-30", ledger([], []), at("2026-12-01T00:59:00Z"))).toBe(false);
    expect(dayIsOver("2026-11-30", ledger([], []), at("2026-12-01T01:00:00Z"))).toBe(true);
    expect(dayIsOver("2026-11-30", ledger([], [job("late", { status: "scheduled" })]), at("2026-12-01T02:00:00Z"))).toBe(false);
  });
});
