import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Ledger } from "../../src/features/ledger";
import { buildReport, customersLedger, customersRange, limitReport, pickedRange, rangeDates, viewRange } from "../../src/features/today/report";
import { EVERYTHING } from "../../src/features/today/reportShows";
import { customerOptions, customersLabel } from "../../src/features/today/CustomersSheet";
import { customerKey, customerNames, matchingCustomers, savedCustomer } from "../../src/features/ledger";
import { reportCsv, reportName } from "../../src/features/today/reportCsv";
import { reportLinkFor, SharedReport, snapshotOf } from "../../src/features/today/reportShare";
import { drawReport } from "../../src/features/today/reportPdf";
import { dayTotals, periodLedger, periodTotals, rentalTotals } from "../../src/features/today/totals";
import { embedFont, PdfDoc } from "../../src/lib/pdf";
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
const lastBalance = (csv: string) => Number(csv.trim().split("\r\n").at(-1)?.split(",").at(-1));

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

  it("writes a row a ride, with its own gas, tolls and car, and the balance running down to take-home", () => {
    const data = ledger();
    const rows = buildReport(pickedRange("2026-11-26", "2026-11-27", data), data, "2026-12-06").rows;
    expect(rows.map(row => [row.date, row.ride, row.income, row.gas, row.tolls, row.parking, row.car, row.expenses, row.net, row.balance])).toEqual([
      ["2026-11-26", "Borough Park → JFK", 85, 5.14, 6.94, 0, 15.63, 27.71, 57.29, 57.29],
      ["2026-11-26", "JFK → Williamsburg", 65, 4.5, 0, 0, 13.03, 17.53, 47.47, 104.76],
      ["2026-11-27", "Williamsburg → Monsey, the long way, with a stop", 150, 0, 0, 0, 24.74, 24.74, 125.26, 230.02],
      ["2026-11-27", "Monsey → Lakewood", null, 0, 0, 0, 0, 0, 0, 230.02],
      // Parking logged for the day, on no ride.
      ["2026-11-27", "Day costs", null, 0, 0, 12, 0, 12, -12, 218.02],
    ]);
  });

  it("splits a cost shared by rides, and keeps gas typed for the day and work drives on no ride on the day's row", () => {
    const data = ledger();
    data.expenses.push({ id: "e3", job_id: null, job_ids: ["j1", "j2"], business_date: "2026-11-26", category: "toll", amount: 10, review_state: "confirmed", source: "manual", notes: null } as never);
    data.drives.push({ ...data.drives[0], id: "d4", job_id: null, category: "business_other", reported_fuel_cost: 2.25 } as never);
    const rows = buildReport(pickedRange("2026-11-26", "2026-11-26", data), data, "2026-12-06").rows;
    expect(rows.map(row => [row.ride, row.tolls, row.gas])).toEqual([["Borough Park → JFK", 11.94, 5.14], ["JFK → Williamsburg", 5, 4.5], ["Day costs", 0, 2.25]]);
    data.expenses.push({ id: "f1", job_id: null, job_ids: [], business_date: "2026-11-26", category: "other", amount: 20, review_state: "confirmed", source: "manual_day_fuel", notes: null } as never);
    const typed = buildReport(pickedRange("2026-11-26", "2026-11-26", data), data, "2026-12-06").rows;
    expect(typed.map(row => [row.ride, row.gas])).toEqual([["Borough Park → JFK", 0], ["JFK → Williamsburg", 0], ["Day costs", 20]]);
  });

  it("ends on take-home when a shared toll's split loses a cent and there's no car or gas to carry it", () => {
    const own = (id: string, pickup: string) => ({ ...job(id, "2026-11-26", pickup, "JFK", 20, 30), rental_id: null, rental_hourly_snapshot: null });
    const data = Ledger.parse({
      settings: {}, rentals: [], drives: [], payments: [], purchases: [],
      jobs: [own("k1", "Borough Park"), own("k2", "Williamsburg")],
      expenses: [{ id: "t1", job_id: null, job_ids: ["k1", "k2"], business_date: "2026-11-26", category: "toll", amount: 10.01, review_state: "confirmed", source: "manual", notes: null }],
    });
    const report = buildReport(pickedRange("2026-11-26", "2026-11-26", data), data, "2026-12-06");
    expect(report.rows.reduce((total, row) => total + row.tolls, 0)).toBeCloseTo(10.01, 9);
    expect(report.rows.at(-1)?.balance).toBe(29.99);
    expect(lastBalance(reportCsv(report))).toBe(29.99);
  });

  it("ends the balance on take-home, by the hour and by the day, with a rental's gas receipts in place of Aximote's", () => {
    for (const settings of [{}, { carRecovery: "day" }]) {
      const data = ledger(settings);
      for (const range of [pickedRange("2026-11-26", "2026-11-26", data), pickedRange("2026-11-20", "2026-11-28", data), viewRange("rental", "2026-11-26", data, null), viewRange("all", "2026-12-06", data, null)]) {
        const report = buildReport(range, data, "2026-12-06");
        expect(lastBalance(reportCsv(report))).toBeCloseTo(Math.round(report.takeHome * 100) / 100, 6);
      }
    }
    const rental = buildReport(viewRange("rental", "2026-11-26", ledger(), null), ledger(), "2026-12-06").rows;
    expect(rental.at(-1)).toMatchObject({ date: "2026-11-30", ride: "Gas receipts", gas: 38.86 });
    // By the day, each rental day has the car on its own row, worked or not.
    const byDay = buildReport(pickedRange("2026-11-20", "2026-11-21", ledger({ carRecovery: "day" })), ledger({ carRecovery: "day" }), "2026-12-06").rows;
    expect(byDay.map(row => [row.date, row.ride, row.car])).toEqual([["2026-11-20", "Day costs", 83.33], ["2026-11-21", "Day costs", 83.34]]);
  });

  it("starts all time on the first day anything counts, the rental's first day when the car counts by the day", () => {
    expect(rangeDates(viewRange("all", "2026-12-06", ledger(), null), ledger(), "2026-12-06")).toEqual({ start: "2026-11-26", end: "2026-12-06" });
    const byDay = ledger({ carRecovery: "day" });
    expect(rangeDates(viewRange("all", "2026-12-06", byDay, null), byDay, "2026-12-06")).toEqual({ start: "2026-11-01", end: "2026-12-06" });
  });

  it("quotes cells that need it and never starts one with a formula", () => {
    const data = ledger();
    const report = buildReport(pickedRange("2026-11-26", "2026-11-27", data), data, "2026-12-06");
    const first = report.rows[0];
    if (first) report.rows[0] = { ...first, ride: '=HYPERLINK("x")' };
    // The columns a report had before Shows, with times, notes, payments and how they were paid left out.
    const old = { ...EVERYTHING, paid: false, times: false, notes: false, method: false };
    const csv = reportCsv(limitReport(report, old));
    expect(csv.startsWith("\uFEFFDate,Ride,Customer,Income,Gas,Tolls,Parking,Other,Car,Expenses,Net,Balance\r\n")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain("2026-11-27,\"Williamsburg → Monsey, the long way, with a stop\",,150.00,,,,,24.74,24.74,125.26,230.02");
    expect(csv).toContain("2026-11-27,Monsey → Lakewood,,,,,,,,0.00,0.00,230.02");
    data.jobs[0] = { ...data.jobs[0], customer: "David Cohen" } as never;
    expect(reportCsv(limitReport(buildReport(pickedRange("2026-11-26", "2026-11-26", data), data, "2026-12-06"), old))).toContain("\r\n2026-11-26,Borough Park → JFK,David Cohen,85.00,");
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

  it("sets a long name on as many lines as it takes, leaving nothing out", async () => {
    const font = async (file: string, name: string) => embedFont(parseTtf(new Uint8Array(readFileSync(join("api/_fonts", file))), name));
    const doc = new PdfDoc({ regular: await font("Geist-Medium.ttf", "Geist-Medium") });
    const name = "Congregation Yetev Lev D'Satmar, 152 Rodney Street, Williamsburg → Newark Liberty International Airport (EWR) Terminal C";
    const lines = doc.lines(name, "regular", 12, 200);
    expect(lines.length).toBeGreaterThan(2);
    lines.forEach(line => expect(doc.width(line, "regular", 12)).toBeLessThanOrEqual(200));
    expect(lines.join(" ")).toBe(name);
    // A word wider than the line is carried on below, every letter kept.
    const word = "Supercalifragilisticexpialidocious-Williamsburg-Brooklyn";
    const broken = doc.lines(word, "regular", 12, 120);
    expect(broken.length).toBeGreaterThan(1);
    expect(broken.join("")).toBe(word);
    expect(doc.lines("JFK", "regular", 12, 200)).toEqual(["JFK"]);
  });

  it("carries a ride whose name runs longer than a page on to the next pages", async () => {
    const font = async (file: string, name: string) => embedFont(parseTtf(new Uint8Array(readFileSync(join("api/_fonts", file))), name));
    const fonts = { regular: await font("Geist-Medium.ttf", "Geist-Medium"), bold: await font("Geist-Bold.ttf", "Geist-Bold") };
    const data = ledger();
    data.jobs[0] = { ...data.jobs[0], pickup: "Borough Park and then the long way round ".repeat(150).trim() } as never;
    const report = buildReport(pickedRange("2026-11-26", "2026-11-26", data), data, "2026-12-06");
    const pdf = new TextDecoder("latin1").decode(drawReport(report, fonts, new Date("2026-12-06T21:00:00Z")));
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(2);
    const dir = process.env.REPORT_SAMPLES;
    if (dir) writeFileSync(join(dir, "page-long.pdf"), drawReport(report, fonts, new Date("2026-12-06T21:00:00Z")));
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
      long: (() => {
        const named = ledger();
        named.rentals[0] = { ...named.rentals[0], vehicle_name: "Toyota Sienna Platinum AWD 8 passenger from Brooklyn Car Rentals on Coney Island Avenue" } as never;
        named.jobs[2] = { ...named.jobs[2], pickup: "Congregation Yetev Lev D'Satmar, 152 Rodney Street, Williamsburg", destination: "Newark Liberty International Airport (EWR) Terminal C Departures" } as never;
        const report = buildReport(viewRange("rental", "2026-11-26", named, null), named, "2026-12-06");
        return { ...report, title: report.title + " · Congregation Yetev Lev D'Satmar Williamsburg" };
      })(),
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

describe("a report link", () => {
  const made = new Date("2026-12-06T21:41:00Z");

  it("keeps the whole report, with each ride's time, payment and costs beside its row", () => {
    const data = ledger();
    const report = buildReport(pickedRange("2026-11-26", "2026-11-27", data), data, "2026-12-06");
    const copy = snapshotOf(report, made);
    expect(SharedReport.parse(JSON.parse(JSON.stringify(copy)))).toEqual(copy);
    expect(copy).toMatchObject({ v: 1, made: "2026-12-06T21:41:00.000Z", title: report.title, takeHome: report.takeHome, gross: 300, estimated: true, flags: report.flags });
    expect(copy.collect).toEqual(report.collect);
    expect(copy.money).toEqual({ paid: 185, cash: 85 });
    expect(copy.rows.map(row => [row.ride, row.kind, row.minutes, row.paid, row.due, row.net, row.balance])).toEqual([
      ["Borough Park → JFK", "ride", 60, 85, 0, 57.29, 57.29],
      ["JFK → Williamsburg", "ride", 50, 0, 65, 47.47, 104.76],
      ["Williamsburg → Monsey, the long way, with a stop", "ride", 95, 100, 50, 125.26, 230.02],
      ["Monsey → Lakewood", "ride", null, 0, 0, 0, 230.02],
      ["Day costs", "day", null, null, null, -12, 218.02],
    ]);
    // Job ids stay in the app.
    expect(JSON.stringify(copy)).not.toContain("\"j1\"");
  });

  it("keeps a rental's car and gas receipts", () => {
    const data = ledger();
    const copy = snapshotOf(buildReport(viewRange("rental", "2026-11-26", data, null), data, "2026-12-06"), made);
    expect(copy.rental).toMatchObject({ name: "Sienna", total: 2500 });
    expect(copy.receipts).toEqual({ amount: 48.5, aximote: 9.637 });
    expect(copy.rows.at(-1)).toMatchObject({ ride: "Gas receipts", kind: "day" });
  });

  it("reads back only a whole copy", () => {
    const data = ledger();
    const copy = snapshotOf(buildReport(pickedRange("2026-11-26", "2026-11-26", data), data, "2026-12-06"), made);
    expect(SharedReport.safeParse({ ...copy, v: 2 }).success).toBe(false);
    expect(SharedReport.safeParse({ ...copy, rows: [{ ...copy.rows[0], net: "57" }] }).success).toBe(false);
    expect(SharedReport.safeParse(null).success).toBe(false);
    expect(reportLinkFor("https://farelookup.vercel.app", "a".repeat(32))).toBe("https://farelookup.vercel.app/r/" + "a".repeat(32));
  });
});

describe("customers", () => {
  const names = customerNames([
    { customer: "David Cohen", business_date: "2026-11-20" },
    { customer: "  david   cohen ", business_date: "2026-11-02" },
    { customer: "Rivka Stern", business_date: "2026-11-21" },
    { customer: "Cohen & Sons", business_date: "2026-11-22" },
    { customer: null, business_date: "2026-11-23" },
  ]);

  it("knows each customer once, in any case or spacing, as last written", () => {
    expect(names).toEqual(["Cohen & Sons", "David Cohen", "Rivka Stern"]);
    expect(customerKey("  David   COHEN ")).toBe("david cohen");
  });

  it("offers names that fit from any word, in any case, never the one already typed", () => {
    expect(matchingCustomers(names, "cohen")).toEqual(["Cohen & Sons", "David Cohen"]);
    expect(matchingCustomers(names, "DAV")).toEqual(["David Cohen"]);
    expect(matchingCustomers(names, "ster")).toEqual(["Rivka Stern"]);
    expect(matchingCustomers(names, "david cohen")).toEqual([]);
    expect(matchingCustomers(names, "  ")).toEqual([]);
  });

  it("saves a name already used in its own spelling, and a new one as typed", () => {
    expect(savedCustomer(names, "david COHEN ")).toBe("David Cohen");
    expect(savedCustomer(names, "  Moshe   Klein ")).toBe("Moshe Klein");
    expect(savedCustomer(names, " ")).toBeNull();
  });

  it("reports some customers' rides alone: their fares, their own gas, tolls and car, and nothing of the day's", () => {
    const data = ledger();
    data.jobs = data.jobs.map(job => ({ ...job, customer: job.id === "j1" ? "David Cohen" : job.id === "j3" ? "david cohen" : job.id === "j2" ? "Rivka Stern" : null }));
    data.expenses.push({ id: "e3", job_id: null, job_ids: ["j1", "j2"], business_date: "2026-11-26", category: "toll", amount: 10, review_state: "confirmed", source: "manual", notes: null } as never);
    const options = customerOptions(data, "2026-11-26", "2026-11-27");
    expect(options).toEqual([{ key: "david cohen", name: "david cohen" }, { key: "rivka stern", name: "Rivka Stern" }, { key: "", name: "No customer" }]);
    const picked = new Set(["david cohen"]);
    expect(customersLabel(options, picked)).toBe("david cohen");
    expect(customersLabel(options, null)).toBe("All");
    expect(customersLabel(options, new Set(["david cohen", ""]))).toBe("2 customers");
    const report = buildReport(customersRange(pickedRange("2026-11-26", "2026-11-27", data)), customersLedger(data, picked), "2026-12-06");
    expect(report.rows.map(row => [row.ride, row.customer, row.income, row.gas, row.tolls, row.parking, row.car])).toEqual([
      ["Borough Park → JFK", "David Cohen", 85, 5.14, 11.94, 0, 15.63],
      ["Williamsburg → Monsey, the long way, with a stop", "david cohen", 150, 0, 0, 0, 24.74],
    ]);
    expect(report.gross).toBe(235);
    expect(report.rows.at(-1)?.balance).toBe(Math.round(report.takeHome * 100) / 100);
    expect(report.money).toEqual({ paid: 185, cash: 85 });
    // A rental's own figures aren't one customer's: the rental period becomes its days.
    expect(customersRange(viewRange("rental", "2026-11-26", data, null)).kind).toBe("period");
    // A drive taken over by a picked ride keeps its gas there, though it still names the ride it came from.
    const moved = ledger();
    moved.jobs = moved.jobs.map(job => ({ ...job, customer: job.id === "j2" ? "Rivka Stern" : null, drive_ids: job.id === "j2" ? ["d1", "d2"] : job.id === "j1" ? [] : job.drive_ids }));
    const week = buildReport(pickedRange("2026-11-24", "2026-11-28", moved), customersLedger(moved, new Set(["rivka stern"])), "2026-12-06");
    expect(week.rows.map(row => [row.ride, row.gas])).toEqual([["JFK → Williamsburg", 9.64]]);
    // Rides with no customer.
    expect(buildReport(pickedRange("2026-11-27", "2026-11-27", data), customersLedger(data, new Set([""])), "2026-12-06").rows.map(row => row.ride)).toEqual(["Monsey → Lakewood"]);
  });
});
