import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { money } from "../../src/lib/money";
import { embedFont, PdfDoc } from "../../src/lib/pdf";
import { parseTtf } from "../../src/lib/ttf";
import { newYorkInstant, newYorkMidnight, workDayRange } from "../../src/features/today/drives";
import { workDay } from "../../src/features/ledger";
import { syncDates } from "../../src/features/today/sync";

describe("fixes from the Dec 8 review", () => {
  it("rounds money to the cent before choosing whether to show cents", () => {
    expect(money(45 + 0.05 + 0.05 + 0.9)).toBe("$46");
    expect(money(85.5)).toBe("$85.50");
    expect(money(-12.5)).toBe("-$12.50");
    expect(money(-0.001)).toBe("$0");
    expect(money(1020)).toBe("$1,020");
  });

  it("reads a typed New York time right on the days the clocks change", () => {
    // Nov 1, 2026: clocks went back at 2 AM; 2:05 PM is EST.
    expect(newYorkInstant("2026-11-01", "14:05")).toBe("2026-11-01T19:05:00.000Z");
    // Mar 8, 2026: clocks went forward at 2 AM; 2:05 PM is EDT.
    expect(newYorkInstant("2026-03-08", "14:05")).toBe("2026-03-08T18:05:00.000Z");
    expect(newYorkInstant("2026-12-07", "00:57")).toBe("2026-12-07T05:57:00.000Z");
    expect(newYorkMidnight("2026-11-01")).toBe("2026-11-01T04:00:00.000Z");
  });

  it("sets text in a column narrower than one letter without stopping", async () => {
    const font = await embedFont(parseTtf(new Uint8Array(readFileSync(join("api/_fonts", "Geist-Medium.ttf"))), "Geist-Medium"));
    const doc = new PdfDoc({ regular: font });
    expect(doc.lines("W", "regular", 12, 1)).toEqual(["W"]);
    expect(doc.lines("WW", "regular", 12, 1)).toEqual(["W", "W"]);
  });
});

describe("a queued toll whose send landed though its answer was lost", () => {
  it("is counted once: the saved row carries the key it was sent with", async () => {
    const { costEntry, Ledger, withPending } = await import("../../src/features/ledger");
    const entry = costEntry({ userId: "u", date: "2026-12-07", category: "toll", amount: 6.94, jobIds: [] }, "key-1");
    const saved = Ledger.parse({
      settings: {}, rentals: [], jobs: [], drives: [], payments: [], purchases: [],
      expenses: [{ id: "3f1c0f0e-0000-4000-8000-000000000001", job_id: null, business_date: "2026-12-07", category: "toll", amount: 6.94, review_state: "confirmed", source: "manual", notes: null, source_key: "key-1" }],
    });
    expect(withPending(saved, [entry]).expenses).toHaveLength(1);
    const notYet = Ledger.parse({ ...saved, expenses: [] });
    expect(withPending(notYet, [entry]).expenses).toHaveLength(1);
  });
});

describe("the work day runs from 4 AM to 4 AM", () => {
  it("puts anything before 4 AM on the night before", () => {
    expect(workDay(new Date("2026-12-07T05:57:00Z"))).toBe("2026-12-06"); // 12:57 AM
    expect(workDay(new Date("2026-12-07T08:59:00Z"))).toBe("2026-12-06"); // 3:59 AM
    expect(workDay(new Date("2026-12-07T09:00:00Z"))).toBe("2026-12-07"); // 4:00 AM
    expect(workDay(new Date("2026-12-07T04:30:00Z"))).toBe("2026-12-06"); // 11:30 PM
    // Daylight saving: 4 AM on Nov 1 is 09:00Z (EST).
    expect(workDay(new Date("2026-11-01T08:30:00Z"))).toBe("2026-10-31");
    expect(workDay(new Date("2026-11-01T09:00:00Z"))).toBe("2026-11-01");
  });

  it("fetches a day's drives from 4 AM to 4 AM", () => {
    expect(workDayRange("2026-12-06")).toEqual({ since: "2026-12-06T09:00:00.000Z", until: "2026-12-07T09:00:00.000Z" });
    expect(workDayRange("2026-10-31")).toEqual({ since: "2026-10-31T08:00:00.000Z", until: "2026-11-01T09:00:00.000Z" });
  });

  it("syncs from the work day of the newest drive", () => {
    const drive = { id: "d", job_id: null, business_date: "2026-12-06", started_at: "2026-12-07T05:57:00Z", ended_at: null, category: "unclassified", source: "aximote", source_key: "api:1",
      origin: null, destination: null, distance_mi: 1, duration_minutes: 1, reported_fuel_cost: null, fuel_gallons: null };
    expect(syncDates([drive], "2026-12-08")).toEqual(["2026-12-06", "2026-12-07", "2026-12-08"]);
  });
});
