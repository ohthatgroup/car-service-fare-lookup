import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { buildReport, pickedRange, rangeDates, viewRange } from "../../src/features/today/report";
import { reportCsv, reportName } from "../../src/features/today/reportCsv";
import { drawReport } from "../../src/features/today/reportPdf";
import { dayTotals, periodLedger, periodTotals, rentalTotals } from "../../src/features/today/totals";
import { embedFont } from "../../src/lib/pdf";
import { parseTtf } from "../../src/lib/ttf";

const rental = { id: "r1", starts_on: "2026-11-01", ends_before: "2026-12-01", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: "Sienna", repayment_required: true };
const job = (id: string, date: string, pickup: string, destination: string, fare: number | null, minutes: number | null) =>
  ({ id, business_date: date, pickup, destination, status: "completed", review_state: "confirmed", fare, working_minutes: minutes, rental_id: "r1", rental_hourly_snapshot: 15.63 });
const ledger = (settings: Record<string, unknown> = {}) => Ledger.parse({
  settings, rentals: [rental],
  jobs: [
    job("j1", "2026-11-26", "Borough Park", "JFK", 85, 60),
    job("j2", "2026-11-26", "JFK", "Williamsburg", 65, 50),
    job("j3", "2026-11-27", "Williamsburg", "Monsey, the long way, with a stop", 150, 95),
    job("j4", "2026-11-27", "Monsey", "Lakewood", null, null),
  ],
  drives: [
    { id: "d1", job_id: "j1", business_date: "2026-11-26", category: "passenger", source: "aximote", source_key: "csv:1", distance_mi: 18.4, duration_minutes: 45, reported_fuel_cost: 5.137 },
    { id: "d2", job_id: "j2", business_date: "2026-11-26", category: "passenger", source: "aximote", source_key: "csv:2", distance_mi: 16.1, duration_minutes: 50, reported_fuel_cost: 4.5 },
    { id: "d3", job_id: null, business_date: "2026-11-27", category: "unclassified", source: "aximote", source_key: "csv:3", distance_mi: 3, duration_minutes: 10, reported_fuel_cost: 1 },
  ],
  payments: [{ id: "p1", job_id: "j1", received_on: "2026-11-26", amount: 85 }, { id: "p2", job_id: "j3", received_on: "2026-11-28", amount: 100 }],
  expenses: [
    { id: "e1", job_id: "j1", job_ids: ["j1"], business_date: "2026-11-26", category: "toll", amount: 6.94, review_state: "confirmed", source: "manual", notes: null },
    { id: "e2", job_id: null, job_ids: [], business_date: "2026-11-27", category: "parking", amount: 12, review_state: "confirmed", source: "manual", notes: null },
  ],
  purchases: [{ id: "g1", business_date: "2026-11-20", purchased_at: null, amount: 48.5, gallons: 12 }],
});
const total = (csv: string) => csv.trim().split("\r\n").slice(1).reduce((sum, row) => sum + Number(row.split(",").at(-4)), 0);

describe("a report", () => {
  it("figures one day exactly as the day on Today", () => {
    const data = ledger();
    const report = buildReport(viewRange("day", "2026-11-26", data, null), data, "2026-12-06");
    const day = dayTotals("2026-11-26", data);
    expect(report).toMatchObject({ single: true, gross: 150, takeHome: day.takeHome, hours: day.hours, title: "Thursday, November 26, 2026" });
    expect(report.costLines).toEqual([{ label: "Gas", detail: null, amount: 9.64 }, { label: "Toll", detail: "Borough Park → JFK", amount: 6.94 }]);
    expect(report.collect).toEqual([{ route: "JFK → Williamsburg", date: "2026-11-26", due: 65 }]);
    expect(report.money).toBeNull();
  });

  it("figures a range as the week does, with what's estimated named and kinds of cost added up", () => {
    const data = ledger();
    const report = buildReport(pickedRange("2026-11-26", "2026-11-27", data), data, "2026-12-06");
    const totals = periodTotals(periodLedger({ start: "2026-11-26", end: "2026-11-27" }, data));
    expect(report.takeHome).toBeCloseTo(totals.takeHome, 9);
    expect(report.title).toBe("Nov 26 – 27, 2026");
    expect(report.flags).toEqual(["Fare missing", "Working time missing", "No gas", "1 drive to match"]);
    expect(report.costLines.map(line => line.label)).toEqual(["Gas", "Tolls", "Parking"]);
    expect(report.money).toEqual({ paid: 185, cash: 85 });
    expect(report.jobs.map(entry => entry.id)).toEqual(["j3", "j4", "j1", "j2"]);
  });

  it("figures a finished rental period with its gas receipts in place of the estimate", () => {
    const data = ledger();
    const report = buildReport(viewRange("rental", "2026-11-26", data, null), data, "2026-12-06");
    const rentalTotalsNow = rentalTotals(data.rentals[0] as never, data, "2026-12-06");
    expect(report.takeHome).toBeCloseTo(rentalTotalsNow.takeHome, 9);
    expect(report.costLines[0]).toEqual({ label: "Gas", detail: "Receipts", amount: 48.5 });
    expect(report.rental).toMatchObject({ name: "Sienna", total: 2500, byDay: false });
    expect(report.receipts).toEqual({ amount: 48.5, aximote: 9.637 });
    // Picking the rental's own days gives the rental report.
    expect(buildReport(pickedRange("2026-11-01", "2026-11-30", data), data, "2026-12-06").rental).not.toBeNull();
  });

  it("writes a spreadsheet whose Amount column adds up to take-home, by the hour and by the day", () => {
    for (const settings of [{}, { carRecovery: "day" }]) {
      const data = ledger(settings);
      for (const range of [pickedRange("2026-11-26", "2026-11-26", data), pickedRange("2026-11-20", "2026-11-28", data), viewRange("rental", "2026-11-26", data, null), viewRange("all", "2026-12-06", data, null)]) {
        const report = buildReport(range, data, "2026-12-06");
        expect(total(reportCsv(report))).toBeCloseTo(Math.round(report.takeHome * 100) / 100, 6);
      }
    }
  });

  it("starts all time on the first day anything counts, the rental's first day when the car counts by the day", () => {
    expect(rangeDates(viewRange("all", "2026-12-06", ledger(), null), ledger(), "2026-12-06")).toEqual({ start: "2026-11-26", end: "2026-12-06" });
    const byDay = ledger({ carRecovery: "day" });
    expect(rangeDates(viewRange("all", "2026-12-06", byDay, null), byDay, "2026-12-06")).toEqual({ start: "2026-11-01", end: "2026-12-06" });
  });

  it("quotes cells that need it and never starts one with a formula", () => {
    const data = ledger();
    const report = buildReport(pickedRange("2026-11-26", "2026-11-27", data), data, "2026-12-06");
    const first = report.lines[0];
    if (first) report.lines[0] = { ...first, description: '=HYPERLINK("x")' };
    const csv = reportCsv(report);
    expect(csv.startsWith("﻿Date,Type,Description,Amount,Hours,Paid,Due\r\n")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain("2026-11-27,Job,\"Williamsburg → Monsey, the long way, with a stop\",150.00,1.58,100.00,50.00");
    expect(reportName("2026-11-26", "2026-11-26")).toBe("farelookup-2026-11-26");
    expect(reportName("2026-11-20", "2026-11-28")).toBe("farelookup-2026-11-20-to-2026-11-28");
  });

  it.runIf(!!process.env.REPORT_SAMPLES)("writes the iPhone tests' made-up week as a sample", async () => {
    const fixture = JSON.parse(readFileSync("tests/fixtures/ledger.json", "utf8")) as Record<string, unknown[]>;
    const data = Ledger.parse({
      settings: { monthlyFixed: 2500, targetHours: 160, gasPrice: 3.5, mpg: 12.6, dailyHours: 8, weeklyHours: 45 },
      rentals: fixture.rentals, jobs: fixture.jobs, drives: fixture.segments, expenses: fixture.expenses,
      purchases: fixture.purchases, allocations: fixture.allocations, payments: fixture.payments,
    });
    const font = async (file: string, name: string) => embedFont(parseTtf(new Uint8Array(readFileSync(join("api/_fonts", file))), name));
    const fonts = { regular: await font("Geist-Medium.ttf", "Geist-Medium"), bold: await font("Geist-Bold.ttf", "Geist-Bold") };
    const dir = process.env.REPORT_SAMPLES ?? "";
    const week = buildReport(viewRange("week", "2026-11-24", data, null), data, "2026-11-24");
    const day = buildReport(viewRange("day", "2026-11-24", data, null), data, "2026-11-24");
    writeFileSync(join(dir, "fixture-week.pdf"), drawReport(week, fonts, new Date("2026-11-24T18:00:00Z")));
    writeFileSync(join(dir, "fixture-day.pdf"), drawReport(day, fonts, new Date("2026-11-24T18:00:00Z")));
    writeFileSync(join(dir, "fixture-week.csv"), reportCsv(week));
  });

  it("makes a PDF with its text set in the embedded font", async () => {
    const font = async (file: string, name: string) => embedFont(parseTtf(new Uint8Array(readFileSync(join("api/_fonts", file))), name));
    const fonts = { regular: await font("Geist-Medium.ttf", "Geist-Medium"), bold: await font("Geist-Bold.ttf", "Geist-Bold") };
    const data = ledger();
    const made = new Date("2026-12-06T21:00:00Z");
    const samples = {
      day: buildReport(pickedRange("2026-11-26", "2026-11-26", data), data, "2026-12-06"),
      range: buildReport(pickedRange("2026-11-20", "2026-11-28", data), data, "2026-12-06"),
      rental: buildReport(viewRange("rental", "2026-11-26", data, null), data, "2026-12-06"),
    };
    for (const [name, report] of Object.entries(samples)) {
      const pdf = drawReport(report, fonts, made);
      const text = new TextDecoder("latin1").decode(pdf);
      expect(text.startsWith("%PDF-1.7")).toBe(true);
      expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
      expect(text).toContain("/Subtype /CIDFontType2");
      expect(text).toContain("/Filter /FlateDecode");
      // Each xref offset points at its object.
      const xref = Number(/startxref\n(\d+)/.exec(text)?.[1]);
      const offsets = text.slice(xref).split("\n").slice(3).filter(line => / 00000 n $/.test(line)).map(line => Number(line.slice(0, 10)));
      offsets.forEach((offset, index) => expect(text.slice(offset, offset + 12)).toMatch(new RegExp("^" + (index + 1) + " 0 obj")));
      // Samples to look at: REPORT_SAMPLES=dir pnpm vitest run tests/unit/report.test.ts
      const dir = process.env.REPORT_SAMPLES;
      if (dir) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, name + ".pdf"), pdf);
        writeFileSync(join(dir, name + ".csv"), reportCsv(report));
      }
    }
  });
});
