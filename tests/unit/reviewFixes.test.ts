import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { money } from "../../src/lib/money";
import { embedFont, PdfDoc } from "../../src/lib/pdf";
import { parseTtf } from "../../src/lib/ttf";
import { newYorkInstant, newYorkMidnight } from "../../src/features/today/drives";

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
  it("puts anything before 4 AM on the night before", async () => {
    const { workDay } = await import("../../src/features/ledger");
    expect(workDay(new Date("2026-12-07T05:57:00Z"))).toBe("2026-12-06"); // 12:57 AM
    expect(workDay(new Date("2026-12-07T08:59:00Z"))).toBe("2026-12-06"); // 3:59 AM
    expect(workDay(new Date("2026-12-07T09:00:00Z"))).toBe("2026-12-07"); // 4:00 AM
    expect(workDay(new Date("2026-11-01T08:30:00Z"))).toBe("2026-10-31"); // 3:30 AM EST, the day clocks went back
    expect(workDay(new Date("2026-11-01T09:00:00Z"))).toBe("2026-11-01");
  });

  it("shows timed rows on the work day while the database keeps their calendar date", async () => {
    const { Ledger, onWorkDays } = await import("../../src/features/ledger");
    const { unclassifiedRow } = await import("../../src/features/today/sync");
    const { workDayRange } = await import("../../src/features/today/drives");
    const ledger = onWorkDays(Ledger.parse({
      settings: {}, rentals: [], payments: [], expenses: [],
      jobs: [{ id: "j", business_date: "2026-12-07", pickup: "A", destination: "B", status: "completed", review_state: "confirmed", fare: 10, started_at: "2026-12-07T06:00:00Z" }],
      drives: [
        { id: "late", job_id: null, business_date: "2026-12-07", category: "unclassified", source: "aximote", source_key: "api:1", started_at: "2026-12-07T05:57:00Z" },
        { id: "day", job_id: null, business_date: "2026-12-07", category: "unclassified", source: "aximote", source_key: "api:2", started_at: "2026-12-07T15:00:00Z" },
        { id: "untimed", job_id: null, business_date: "2026-12-07", category: "unclassified", source: "manual_car_trip", source_key: "m", started_at: null },
      ],
      purchases: [{ id: "g", business_date: "2026-12-07", purchased_at: "2026-12-07T07:00:00Z", amount: 40, gallons: null }],
    }));
    expect(ledger.drives.map(drive => drive.business_date)).toEqual(["2026-12-06", "2026-12-07", "2026-12-07"]);
    expect(ledger.jobs[0]?.business_date).toBe("2026-12-06");
    expect(ledger.purchases[0]?.business_date).toBe("2026-12-06");
    // Saved on its calendar date, fetched with the night before.
    expect(unclassifiedRow({ source_key: "api:1", started_at: "2026-12-07T05:57:00Z", ended_at: "2026-12-07T07:13:00Z", distance_mi: 47, duration_minutes: 76, fuel_gallons: 3, origin: null, destination: null }, "u", 3.5).business_date).toBe("2026-12-07");
    expect(workDayRange("2026-12-06")).toEqual({ since: "2026-12-06T09:00:00.000Z", until: "2026-12-07T09:00:00.000Z" });
  });
});
