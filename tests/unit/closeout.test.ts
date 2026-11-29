import { describe, expect, it } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { aximoteTotals, closeoutRow, closeoutState, compareTotals, recordedTotals, toCheck } from "../../src/features/today/closeout";

const ledger = (over: Partial<Record<string, unknown[]>> = {}) => Ledger.parse({
  settings: {}, rentals: [],
  jobs: [{ id: "j1", business_date: "2026-11-26", pickup: "A", destination: "B", status: "completed", review_state: "confirmed", fare: 85, working_minutes: 60, drive_ids: ["d1"] }],
  drives: [{ id: "d1", job_id: "j1", business_date: "2026-11-26", category: "passenger", source: "aximote", source_key: "csv:1", distance_mi: 18.4, duration_minutes: 45 }],
  ...over,
});

describe("closing out a day", () => {
  it("compares the day's drives with Aximote: trips exactly, miles to a tenth, minutes to one", () => {
    const rows = compareTotals(recordedTotals("2026-11-26", ledger().drives), aximoteTotals([{ distance_mi: 18.45, duration_minutes: 45.6 }]));
    expect(rows.map(row => [row.key, row.matches])).toEqual([["count", true], ["miles", true], ["minutes", true]]);
    const short = compareTotals(recordedTotals("2026-11-26", ledger().drives), aximoteTotals([{ distance_mi: 18.4, duration_minutes: 45 }, { distance_mi: 3, duration_minutes: 10 }]));
    expect(short.map(row => [row.key, row.difference, row.matches])).toEqual([["count", 1, false], ["miles", 3, false], ["minutes", 10, false]]);
  });

  it("leaves a blank Aximote total uncompared, but an incomplete saved total never matches a given one", () => {
    const blank = compareTotals(recordedTotals("2026-11-26", ledger().drives), { count: 1, miles: null, minutes: null });
    expect(blank.map(row => row.matches)).toEqual([true, true, true]);
    const incomplete = compareTotals({ count: 1, miles: null, minutes: 45 }, { count: 1, miles: 18.4, minutes: 45 });
    expect(incomplete.map(row => row.matches)).toEqual([true, false, true]);
  });

  it("lists jobs missing a fare or time and drives still to match", () => {
    const day = ledger({
      jobs: [{ id: "j1", business_date: "2026-11-26", pickup: "A", destination: "B", status: "completed", review_state: "confirmed", fare: null, working_minutes: 60 }],
      drives: [{ id: "d2", job_id: null, business_date: "2026-11-26", category: "unclassified", source: "aximote", source_key: "csv:2" }],
    });
    const items = toCheck("2026-11-26", day);
    expect(items.jobs.map(job => job.id)).toEqual(["j1"]);
    expect(items.drives.map(drive => drive.id)).toEqual(["d2"]);
  });

  it("stays closed until the day's driving changes", () => {
    const day = ledger();
    const row = closeoutRow("u1", "2026-11-26", day, { count: 1, miles: 18.4, minutes: 45 }, new Date("2026-11-26T22:00:00Z"));
    const closed = { ...day, reconciliations: [row] };
    expect(closeoutState("2026-11-26", closed)).toMatchObject({ state: "closed", reference: { count: 1 } });
    const changed = { ...closed, jobs: closed.jobs.map(job => ({ ...job, working_minutes: 70 })) };
    expect(closeoutState("2026-11-26", changed).state).toBe("changed");
    expect(closeoutState("2026-11-25", closed).state).toBe("open");
  });

  it("keeps notes that weren't the app's own", () => {
    const day = { ...ledger(), reconciliations: [{ business_date: "2026-11-26", state: "open", reviewed_at: null, notes: "fuel checked by hand" }] };
    expect(closeoutRow("u1", "2026-11-26", day, { count: 1, miles: 18.4, minutes: 45 }).notes).toContain("fuel checked by hand");
  });
});

describe("transactions", async () => {
  const { transactions } = await import("../../src/features/today/TransactionsSheet");
  it("lists payments received, gas receipts and costs, newest first, leaving out gas-used amounts and rows with no date", () => {
    const day = Ledger.parse({
      settings: {}, rentals: [], jobs: [], drives: [],
      payments: [{ id: "p1", job_id: "j1", received_on: "2026-11-26", amount: 85 }, { id: "p2", job_id: "j1", received_on: null, amount: 10 }],
      purchases: [{ id: "g1", business_date: "2026-11-25", purchased_at: null, amount: 40, gallons: 11 }],
      expenses: [
        { id: "e1", job_id: null, job_ids: ["a", "b"], business_date: "2026-11-26", category: "toll", amount: 7, review_state: "confirmed", source: "manual", notes: null },
        { id: "e2", job_id: null, business_date: "2026-11-26", category: "other", amount: 18, review_state: "confirmed", source: "manual_day_fuel", notes: null },
      ],
    });
    expect(transactions(day, null, null).map(entry => [entry.label, entry.date, entry.amount, entry.detail])).toEqual([
      ["Payment", "2026-11-26", 85, undefined], ["Toll", "2026-11-26", -7, "2 jobs"], ["Gas receipt", "2026-11-25", -40, "11 gal"],
    ]);
    expect(transactions(day, "2026-11-26", "2026-11-26")).toHaveLength(2);
  });
});
