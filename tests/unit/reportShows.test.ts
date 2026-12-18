import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveReportFrom } from "../../server/liveRentalReport";
import { Ledger } from "../../src/features/ledger";
import { buildReport, limitReport, pickedRange, type ReportRange } from "../../src/features/today/report";
import { reportCsv } from "../../src/features/today/reportCsv";
import { drawReport } from "../../src/features/today/reportPdf";
import { SharedReport, snapshotOf } from "../../src/features/today/sharedReportModel";
import { DEFAULT_SHOWS, EVERYTHING, SHOWS, showsFor, showsLabel, withShows, type Shows } from "../../src/features/today/reportShows";
import { embedFont } from "../../src/lib/pdf";
import { parseTtf } from "../../src/lib/ttf";

const rental = { id: "r1", starts_on: "2026-11-01", ends_before: "2026-12-01", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: "Sienna", repayment_required: true };
const data = Ledger.parse({
  settings: {}, rentals: [rental],
  jobs: [
    { id: "j1", business_date: "2026-11-26", pickup: "Borough Park", destination: "JFK", customer: "Blink Express", status: "completed", review_state: "confirmed", fare: 85,
      working_minutes: 60, waiting_minutes: 15, started_at: "2026-11-26T14:00:00+00:00", ended_at: "2026-11-26T15:00:00+00:00", notes: "Gate code 4411, call Dovid", rental_id: "r1", rental_hourly_snapshot: 15.63 },
    { id: "j2", business_date: "2026-11-26", pickup: "JFK", destination: "Williamsburg", customer: "Blink Express", status: "completed", review_state: "confirmed", fare: 65,
      working_minutes: 50, rental_id: "r1", rental_hourly_snapshot: 15.63 },
  ],
  drives: [{ id: "d1", job_id: "j1", business_date: "2026-11-26", category: "passenger", source: "aximote", source_key: "csv:1", distance_mi: 18.4, duration_minutes: 45, reported_fuel_cost: 5.1 }],
  payments: [{ id: "p1", job_id: "j1", received_on: "2026-11-26", amount: 85, method: "zelle" }, { id: "p2", job_id: "j2", received_on: "2026-11-26", amount: 20, method: "Zelle" }],
  expenses: [
    { id: "e1", job_id: "j1", job_ids: ["j1"], business_date: "2026-11-26", category: "toll", amount: 6.94, review_state: "confirmed", source: "manual", notes: null },
    { id: "e2", job_id: null, job_ids: [], business_date: "2026-11-26", category: "parking", amount: 12, review_state: "confirmed", source: "manual", notes: null },
  ],
});
const week = () => buildReport(pickedRange("2026-11-25", "2026-11-27", data), data, "2026-12-06");
const only = (...on: (keyof Shows)[]): Shows => Object.fromEntries(SHOWS.map(show => [show, on.includes(show)])) as Shows;

describe("what a report shows", () => {
  it("opens each customer on what it showed last, and anyone else on everything but notes", () => {
    expect(showsFor(undefined, "blink express")).toEqual(DEFAULT_SHOWS);
    expect(DEFAULT_SHOWS.notes).toBe(false);
    const saved = withShows(undefined, "blink express", only("fares", "times"));
    expect(saved).toEqual({ "blink express": ["paid", "notes", "method", "costs"] });
    expect(showsFor(saved, "blink express")).toEqual(only("fares", "times"));
    expect(showsFor(saved, "comfort rides")).toEqual(DEFAULT_SHOWS);
    expect(showsFor(saved, null)).toEqual(DEFAULT_SHOWS);
    expect(showsLabel(EVERYTHING)).toBe("All");
    expect(showsLabel(only("fares", "times"))).toBe("2 of 6");
  });

  it("carries each ride's times, note and how it was paid", () => {
    const job = week().jobs.find(entry => entry.id === "j1");
    expect(job).toMatchObject({ start: "2026-11-26T14:00:00+00:00", end: "2026-11-26T15:00:00+00:00", waiting: 15, notes: "Gate code 4411, call Dovid", methods: ["Zelle"] });
  });

  it("takes out costs and take-home entirely, leaving each ride's fare as its own", () => {
    const report = limitReport(week(), only("fares", "paid"));
    expect(report).toMatchObject({ takeHome: 0, costs: 0, car: 0, costLines: [], rental: null, receipts: null, flags: [], gross: 150 });
    expect(report.rows.every(row => row.jobId && row.expenses === 0 && row.net === row.income)).toBe(true);
    expect(report.rows.at(-1)?.balance).toBe(150);
    const snapshot = SharedReport.parse(snapshotOf(report));
    expect(snapshot.rows.map(row => row.kind)).toEqual(["ride", "ride"]);
    expect(JSON.stringify(snapshot)).not.toMatch(/Gate code|Zelle|Sienna/);
    expect(reportCsv(report).split("\r\n")[0]).toBe("\uFEFFDate,Ride,Customer,Income,Paid,Due");
  });

  it("takes out fares, payments, times, notes and methods when they're off", () => {
    const report = limitReport(week(), only("costs"));
    expect(report.gross).toBe(0);
    expect(report.collect).toEqual([]);
    expect(report.money).toBeNull();
    expect(report.hours).toBe(0);
    expect(report.jobs.every(job => job.fare == null && job.due === 0 && job.minutes == null && job.start == null && job.notes == null && !job.methods.length)).toBe(true);
    expect(report.rows.every(row => row.income == null)).toBe(true);
    expect(reportCsv(report).split("\r\n")[0]).toBe("\uFEFFDate,Ride,Customer,Gas,Tolls,Parking,Other,Car,Expenses,Net,Balance");
  });

  it("puts what's on in the spreadsheet", () => {
    const csv = reportCsv(limitReport(week(), EVERYTHING));
    expect(csv.split("\r\n")[0]).toBe("\uFEFFDate,Ride,Customer,Start,End,Working minutes,Waiting minutes,Payment method,Notes,Income,Paid,Due,Gas,Tolls,Parking,Other,Car,Expenses,Net,Balance");
    expect(csv).toContain("2026-11-26,Borough Park → JFK,Blink Express,9:00 AM,10:00 AM,60.00,15.00,Zelle,\"Gate code 4411, call Dovid\",85.00,85.00,,");
    expect(csv).toMatch(/JFK → Williamsburg,Blink Express,,,50.00,,Zelle,,65.00,20.00,45.00,/);
  });

  it("draws a PDF with any parts switched off", async () => {
    const font = async (file: string, name: string) => embedFont(parseTtf(new Uint8Array(readFileSync(join("api/_fonts", file))), name));
    const fonts = { regular: await font("Geist-Medium.ttf", "Geist-Medium"), bold: await font("Geist-Bold.ttf", "Geist-Bold") };
    for (const shows of [EVERYTHING, only(), only("fares"), only("times"), only("costs"), only("fares", "times", "notes", "method")]) {
      const pdf = drawReport(limitReport(week(), shows), fonts);
      expect(new TextDecoder("latin1").decode(pdf.subarray(0, 8))).toBe("%PDF-1.7");
    }
  });
});

describe("a live link", () => {
  const range: ReportRange = { kind: "rental", start: "2026-11-01", end: "2026-11-30", rental };
  const live = (shows: Shows | undefined) => {
    const frozen = snapshotOf(limitReport(buildReport(range, data, "2026-11-27"), shows ?? EVERYTHING), new Date("2026-11-27T12:00:00Z"));
    if (!shows) delete frozen.shows;
    // The live read leaves notes out.
    const ledger = { ...data, jobs: data.jobs.map(job => ({ ...job, notes: null })) };
    return liveReportFrom({ snapshot: frozen, ledger }, new Date("2026-11-28T12:00:00Z")) as SharedReport | null;
  };

  it("keeps what was switched off out of every fresh copy", () => {
    const result = live(only("fares", "notes"));
    expect(result).toMatchObject({ live: true, takeHome: 0, rental: null, costLines: [], money: null, collect: [] });
    expect(result?.rows.find(row => row.ride === "Borough Park → JFK")?.notes).toBe("Gate code 4411, call Dovid");
    expect(JSON.stringify(result)).not.toMatch(/Zelle|"start":"2026-11-26T/);
  });

  it("adds no times, notes or payment methods to a link made before Shows", () => {
    const result = live(undefined);
    expect(result?.shows).toBeUndefined();
    expect(result?.rows.every(row => !row.start && !row.notes && !row.methods?.length)).toBe(true);
  });
});
