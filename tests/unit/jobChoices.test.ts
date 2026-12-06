import { describe, expect, it } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { dayChoices, jobStart, searchChoices, shortPlace, shortRoute } from "../../src/features/today/jobChoices";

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
