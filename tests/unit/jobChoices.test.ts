import { describe, expect, it } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { dayChoices, jobEnd, overnight, jobStart, searchChoices, shortPlace, shortRoute } from "../../src/features/today/jobChoices";
import { returnFrom, toMatch } from "../../src/features/today/sync";

const job = (id: string, date: string, pickup: string, destination: string, started: string | null, customer: string | null = null) =>
  ({ id, business_date: date, pickup, destination, status: "completed", review_state: "confirmed", fare: 95, working_minutes: 60, started_at: started, customer });
const data = () => Ledger.parse({
  settings: {}, rentals: [],
  jobs: [
    job("a", "2026-11-24", "Borough Park", "JFK", "2026-11-24T13:00:00Z"),
    job("b", "2026-11-24", "Congregation Yetev Lev D'Satmar, 152 Rodney Street, Williamsburg", "Newark Liberty International Airport (EWR)", null, "David Cohen"),
    job("c", "2026-11-24", "JFK", "Williamsburg", "2026-11-24T19:00:00Z"),
    job("d", "2026-11-20", "Monsey", "LGA", "2026-11-20T15:00:00Z", "Rivka Stern"),
    { ...job("x", "2026-11-24", "Lakewood", "JFK", null), status: "cancelled" },
  ],
  drives: [{ id: "d1", job_id: "b", business_date: "2026-11-24", category: "passenger", source: "aximote", source_key: "api:1", started_at: "2026-11-24T16:00:00Z", distance_mi: 3, duration_minutes: 10 }],
  payments: [], expenses: [], purchases: [],
});

describe("choosing the ride a drive was for", () => {
  it("lists the drive's day with the ride nearest the drive first, and the picked ride on top wherever it's from", () => {
    const ledger = data();
    expect(jobStart(ledger.jobs[1] as never, ledger.drives)).toBe("2026-11-24T16:00:00Z");
    expect(dayChoices(ledger, "2026-11-24", "2026-11-24T18:30:00Z", null).map(choice => choice.job.id)).toEqual(["c", "b", "a"]);
    expect(dayChoices(ledger, "2026-11-24", "2026-11-24T12:00:00Z", null).map(choice => choice.job.id)).toEqual(["a", "b", "c"]);
    // No drive time: in the order the rides started.
    expect(dayChoices(ledger, "2026-11-24", null, null).map(choice => choice.job.id)).toEqual(["a", "b", "c"]);
    expect(dayChoices(ledger, "2026-11-24", "2026-11-24T18:30:00Z", "d").map(choice => choice.job.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("finds any ride by place, customer or date, in any case, nearest the drive's day first", () => {
    const ledger = data();
    const ids = (query: string) => searchChoices(ledger, query, "2026-11-24").map(choice => choice.job.id);
    expect(ids("jfk")).toEqual(["c", "a"]);
    expect(ids("cohen")).toEqual(["b"]);
    expect(ids("monsey stern")).toEqual(["d"]);
    expect(ids("nov 20")).toEqual(["d"]);
    expect(ids("11/20")).toEqual(["d"]);
    expect(ids("friday")).toEqual(["d"]);
    expect(ids("lakewood")).toEqual([]);
    expect(ids("  ")).toEqual([]);
  });

  it("names a ride by its places' own names in the list", () => {
    expect(shortPlace("Congregation Yetev Lev D'Satmar, 152 Rodney Street, Williamsburg")).toBe("Congregation Yetev Lev D'Satmar");
    expect(shortRoute({ pickup: "Beth Medrash, 152 Rodney Street", destination: "JFK" })).toBe("Beth Medrash → JFK");
    expect(shortRoute({ pickup: null, destination: null })).toBe("Job");
  });
});

describe("a drive in the small hours, after a ride that ran past midnight", () => {
  // Sunday Dec 6: a ride in the evening and one that ended at 12:40 AM. Monday Dec 7: a morning ride.
  const night = () => Ledger.parse({
    settings: {}, rentals: [],
    jobs: [
      job("eve", "2026-12-06", "Borough Park", "Monsey", "2026-12-06T23:00:00Z"),
      { ...job("late", "2026-12-06", "Monsey", "JFK", null), drive_ids: ["p1"] },
      job("notime", "2026-12-06", "Lakewood", "LGA", null),
      job("morning", "2026-12-07", "Williamsburg", "EWR", "2026-12-07T14:00:00Z"),
    ],
    drives: [
      { id: "p1", job_id: "late", business_date: "2026-12-06", category: "passenger", source: "aximote", source_key: "api:1", started_at: "2026-12-07T04:10:00Z", ended_at: "2026-12-07T05:40:00Z", distance_mi: 40, duration_minutes: 90 },
      { id: "back", job_id: null, business_date: "2026-12-07", category: "unclassified", source: "aximote", source_key: "api:2", started_at: "2026-12-07T05:57:00Z", ended_at: "2026-12-07T07:13:00Z", distance_mi: 47, duration_minutes: 76 },
      { id: "noon", job_id: null, business_date: "2026-12-07", category: "unclassified", source: "aximote", source_key: "api:3", started_at: "2026-12-07T17:00:00Z", ended_at: "2026-12-07T17:30:00Z", distance_mi: 5, duration_minutes: 30 },
    ],
    payments: [], expenses: [], purchases: [],
  });

  it("lists the night before's rides too, the one that ended nearest the drive first", () => {
    const ledger = night();
    expect(jobEnd(ledger.jobs[1] as never, ledger.drives)).toBe("2026-12-07T05:40:00Z");
    expect(overnight("2026-12-07T05:57:00Z")).toBe(true);
    expect(overnight("2026-12-07T03:00:00Z")).toBe(true);
    expect(overnight("2026-12-07T17:00:00Z")).toBe(false);
    expect(dayChoices(ledger, "2026-12-07", "2026-12-07T05:57:00Z", null).map(choice => choice.job.id)).toEqual(["late", "eve", "morning", "notime"]);
    // Later in the day, only the day's own rides.
    expect(dayChoices(ledger, "2026-12-07", "2026-12-07T17:00:00Z", null).map(choice => choice.job.id)).toEqual(["morning"]);
  });

  it("puts the night before's rides with no time ahead of the day's when nothing is timed", () => {
    const ledger = Ledger.parse({ ...night(), jobs: [job("today", "2026-12-07", "A", "B", null), job("last", "2026-12-06", "C", "D", null)], drives: [] });
    expect(dayChoices(ledger, "2026-12-07", "2026-12-07T05:57:00Z", null).map(choice => choice.job.id)).toEqual(["last", "today"]);
  });

  it("suggests the drive home as the drive back empty from the ride it followed", () => {
    const ledger = night();
    const suggested = toMatch("2026-12-07", ledger);
    expect(suggested.find(entry => entry.drive.id === "back")?.suggested).toEqual({ jobId: "late", kind: "empty_return" });
    // Hours after any ride ended, nothing is suggested.
    expect(suggested.find(entry => entry.drive.id === "noon")?.suggested.jobId ?? null).toBeNull();
    expect(returnFrom(ledger.drives[2] as never, "2026-12-07", ledger)).toBeNull();
  });

  it("takes the drive home over a ride logged the next morning, but not over a ride it led straight to", () => {
    const ledger = night();
    const morning = { ...job("logged", "2026-12-07", "Borough Park", "LGA", null), created_at: "2026-12-07T13:30:00Z" };
    const later = Ledger.parse({ ...ledger, jobs: [...ledger.jobs, morning] });
    expect(toMatch("2026-12-07", later).find(entry => entry.drive.id === "back")?.suggested).toEqual({ jobId: "late", kind: "empty_return" });
    const soon = Ledger.parse({ ...ledger, jobs: [...ledger.jobs, { ...morning, created_at: "2026-12-07T07:15:00Z" }] });
    expect(toMatch("2026-12-07", soon).find(entry => entry.drive.id === "back")?.suggested.jobId).toBe("logged");
  });

  it("works the same for a drive saved on the night before's work day, and offers the next day's rides to a late drive", () => {
    const ledger = night();
    // From 4 AM to 4 AM: the 12:57 AM drive is Sunday's.
    const moved = Ledger.parse({ ...ledger, drives: ledger.drives.map(drive => (drive.id === "back" ? { ...drive, business_date: "2026-12-06" } : drive)) });
    expect(dayChoices(moved, "2026-12-06", "2026-12-07T05:57:00Z", null).map(choice => choice.job.id)).toEqual(["late", "eve", "morning", "notime"]);
    expect(toMatch("2026-12-06", moved).find(entry => entry.drive.id === "back")?.suggested).toEqual({ jobId: "late", kind: "empty_return" });
    // 10 PM Sunday: Monday's rides are offered too, nearest first.
    expect(dayChoices(moved, "2026-12-06", "2026-12-07T03:00:00Z", null).map(choice => choice.job.id)).toEqual(["late", "eve", "morning", "notime"]);
    expect(dayChoices(moved, "2026-12-06", "2026-12-06T17:00:00Z", null).map(choice => choice.job.id)).toEqual(["eve", "late", "notime"]);
  });

  it("suggests nothing when another ride started in between", () => {
    const ledger = night();
    const busy = Ledger.parse({ ...ledger, jobs: [...ledger.jobs, job("between", "2026-12-07", "JFK", "Borough Park", "2026-12-07T05:50:00Z")] });
    expect(returnFrom(busy.drives[1] as never, "2026-12-07", busy)).toBeNull();
  });
});
