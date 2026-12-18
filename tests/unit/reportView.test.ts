import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveReportFrom } from "../../server/liveRentalReport";
import { customerKey, Ledger } from "../../src/features/ledger";
import { pickedRange, type ReportRange } from "../../src/features/today/report";
import { ALL_PICKS, CUSTOMER_PICKS, picksFor, picksKey, shows, toggleGroup, toggleItem, type Picks } from "../../src/features/today/reportPicks";
import { buildView, ReportView, viewCsv } from "../../src/features/today/reportView";
import { drawView } from "../../src/features/today/reportViewPdf";
import { embedFont } from "../../src/lib/pdf";
import { parseTtf } from "../../src/lib/ttf";

const rental = { id: "r1", starts_on: "2026-11-23", ends_before: "2026-12-21", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: null, repayment_required: true };
const job = (id: string, date: string, pickup: string, destination: string, fare: number, minutes: number, customer: string, extra: Record<string, unknown> = {}) =>
  ({ id, business_date: date, pickup, destination, customer, status: "completed", review_state: "confirmed", fare, working_minutes: minutes, rental_id: "r1", rental_hourly_snapshot: 15.63, ...extra });
const data = Ledger.parse({
  settings: {}, rentals: [rental],
  jobs: [
    job("j1", "2026-11-29", "Williamsburg Park", "Paid standby", 250, 150, "Joel Lebowitz", { notes: "Call 347-555-0100", source: "manual" }),
    job("j2", "2026-11-26", "Ralph Avenue", "Lee Avenue", 65, 64, "Joel Lebowitz"),
    job("j3", "2026-11-27", "Borough Park", "JFK", 120, 60, "I N K Massanger"),
  ],
  drives: [{ id: "d1", job_id: "j3", business_date: "2026-11-27", category: "passenger", source: "aximote", source_key: "csv:1", distance_mi: 18.4, duration_minutes: 45, reported_fuel_cost: 5.1 }],
  payments: [
    { id: "p1", job_id: "j1", received_on: "2026-12-04", amount: 250, method: "Zelle" },
    { id: "p2", job_id: "j2", received_on: "2026-11-27", amount: 65, method: "zelle" },
    { id: "p3", job_id: "j3", received_on: "2026-11-28", amount: 20, method: "cash" },
  ],
  expenses: [
    { id: "e1", job_id: "j1", job_ids: ["j1"], business_date: "2026-11-29", category: "charging", amount: 58.88, review_state: "confirmed", source: "manual", notes: "Charging customer vehicle" },
    { id: "e2", job_id: "j1", job_ids: ["j1"], business_date: "2026-11-29", category: "charging", amount: 34.81, review_state: "confirmed", source: "manual", notes: null },
    { id: "e3", job_id: "j1", job_ids: ["j1"], business_date: "2026-11-29", category: "parking", amount: 14, review_state: "confirmed", source: "manual", notes: null },
    { id: "e4", job_id: "j3", job_ids: ["j3"], business_date: "2026-11-27", category: "toll", amount: 6.94, review_state: "confirmed", source: "ezpass", notes: "Verrazzano Bridge 9:13:29 PM, posted Nov 28\nmore" },
    { id: "e5", job_id: null, job_ids: [], business_date: "2026-11-27", category: "other", amount: 30, review_state: "estimated", source: "manual_day_fuel", notes: null },
    { id: "e6", job_id: null, job_ids: [], business_date: "2026-12-01", category: "other", amount: 500, review_state: "confirmed", source: "rental_payment", notes: "r1" },
  ],
  purchases: [{ id: "g1", business_date: "2026-11-28", purchased_at: null, amount: 48.5, gallons: 12 }],
});
const range = pickedRange("2026-11-23", "2026-12-20", data);
const joel = new Set([customerKey("Joel Lebowitz")]);
const on = (picks: Picks, ...changes: [string, boolean][]) => changes.reduce((next, [name, value]) => ((["rides", "payments", "costs", "car", "takeHome"] as string[]).includes(name)
  ? toggleGroup(next, name as never, value) : toggleItem(next, name as never, value)), picks);

describe("a report as picked", () => {
  it("keeps picks per customer and for all customers, and starts a customer with take-home, car and costs off", () => {
    expect(picksKey(null)).toBe("*");
    expect(picksKey(joel)).toBe("joel lebowitz");
    expect(picksKey(new Set(["a", "b"]))).toBeNull();
    expect(picksFor(undefined, "*")).toEqual(ALL_PICKS);
    expect(picksFor(undefined, "joel lebowitz")).toEqual(CUSTOMER_PICKS);
    for (const item of ["takeHome", "rentalCost", "tolls", "notes"] as const) expect(shows(CUSTOMER_PICKS, item)).toBe(false);
    const saved = on(CUSTOMER_PICKS, ["costs", true]);
    expect(picksFor({ "joel lebowitz": saved }, "joel lebowitz")).toEqual(saved);
  });

  it("shows Joel his rides, what he paid and only the costs picked", () => {
    const picks = on(CUSTOMER_PICKS, ["costs", true], ["tolls", false], ["other", false]);
    const view = ReportView.parse(buildView(range, data, "2026-12-18", picks, joel, "Joel Lebowitz"));
    expect(view.title).toBe("Nov 23 – Dec 20, 2026 · Joel Lebowitz");
    expect(view.tiles).toEqual([{ label: "Fares", value: "$315" }, { label: "Paid", value: "$315" }, { label: "Still due", value: "$0" }, { label: "Costs", value: "$107.69" }]);
    expect(view.car).toEqual([]);
    expect(view.days.map(day => day.date)).toEqual(["2026-11-29", "2026-11-26"]);
    expect(view.days[0]?.rides[0]).toEqual({
      title: "Williamsburg Park → Paid standby", facts: ["Working 2 hr 30 min"], fare: "$250", notes: null,
      lines: [{ label: "Paid · Dec 4", detail: "$250" }, { label: "Charging", detail: "$58.88" }, { label: "Charging", detail: "$34.81" }, { label: "Parking", detail: "$14" }],
    });
    expect(view.sections).toEqual([]);
    const text = JSON.stringify(view);
    for (const hidden of ["Take-home", "347-555", "Zelle", "Massanger", "Borough Park", "48.5", "Rental"]) expect(text).not.toContain(hidden);
    expect(viewCsv(view).split("\r\n")[0]).toBe("\uFEFFDate,Pickup,Drop-off,Working minutes,Fare,Paid,Still due,Parking,Charging");
  });

  it("shows the car's owner everything, gas counted once in the costs", () => {
    const view = buildView(range, data, "2026-12-18", ALL_PICKS, null, null);
    expect(view.tiles.map(tile => tile.label)).toEqual(["Fares", "Hours worked", "Paid", "Still due", "Paid over", "Costs", "Take-home", "Per hour"]);
    // Tolls, parking, charging and the gas receipt; the estimate and each drive's gas measure the same gas.
    expect(view.tiles.find(tile => tile.label === "Costs")?.value).toBe("$163.13");
    expect(view.car).toEqual([
      { label: "Rental cost, Nov 23 – Dec 20", detail: "$2,500" }, { label: "Car cost per hour", detail: expect.stringMatching(/^\$/) as string },
      { label: "Planned hours", detail: "160 hr" }, { label: "Rental payment, Dec 1", detail: "$500" },
    ]);
    const ink = view.days.find(day => day.date === "2026-11-27")?.rides[0];
    expect(ink?.facts).toEqual(["I N K Massanger", "Working 1 hr", "18.4 mi", "With passenger 18.4 mi"]);
    expect(ink?.lines).toEqual([{ label: "Paid · Nov 28 · Cash", detail: "$20" }, { label: "Still due", detail: "$100" }, { label: "Toll · Verrazzano Bridge 9:13:29 PM", detail: "$6.94" }, { label: "Gas", detail: "$5.10" }]);
    expect(view.days.find(day => day.date === "2026-11-29")?.rides[0]?.notes).toBe("Call 347-555-0100");
    expect(view.sections.map(section => section.title)).toEqual(["Gas receipts", "Gas estimates"]);
  });

  it("lists payments and costs on their own without rides, and keeps no dates when Date is off", () => {
    const noRides = buildView(range, data, "2026-12-18", on(CUSTOMER_PICKS, ["rides", false], ["costs", true]), joel, "Joel Lebowitz");
    expect(noRides.days).toEqual([]);
    expect(noRides.sections.map(section => section.title)).toEqual(["Payments", "Ride costs"]);
    expect(viewCsv(noRides).split("\r\n")[0]).toBe("\uFEFFSection,Item,Amount");
    const noDates = buildView(range, data, "2026-12-18", on(CUSTOMER_PICKS, ["date", false]), joel, "Joel Lebowitz");
    expect(noDates.days.map(day => day.date)).toEqual([null]);
  });

  it("draws a PDF", async () => {
    const font = async (file: string, name: string) => embedFont(parseTtf(new Uint8Array(readFileSync(join("api/_fonts", file))), name));
    const fonts = { regular: await font("Geist-Medium.ttf", "Geist-Medium"), bold: await font("Geist-Bold.ttf", "Geist-Bold") };
    for (const picks of [ALL_PICKS, CUSTOMER_PICKS, { groups: [], items: [] }]) {
      const pdf = drawView(buildView(range, data, "2026-12-18", picks, null, null), fonts);
      expect(new TextDecoder("latin1").decode(pdf.subarray(0, 8))).toBe("%PDF-1.7");
    }
  });

  it("refreshes a live link with the same picks and customers, keeping each ride's note as sent", () => {
    const rentalRange: ReportRange = { kind: "rental", start: "2026-11-23", end: "2026-12-20", rental };
    const picks = on(CUSTOMER_PICKS, ["notes", true]);
    const frozen = buildView(rentalRange, data, "2026-11-30", picks, joel, "Joel Lebowitz", new Date("2026-11-30T12:00:00Z"));
    const later = { ...data, jobs: [...data.jobs.map(entry => ({ ...entry, notes: null })), job("j4", "2026-12-02", "Monsey", "Lakewood", 90, 40, "Joel Lebowitz")] };
    const result = liveReportFrom({ snapshot: frozen, ledger: later, customer_keys: ["Joel Lebowitz"] }, new Date("2026-12-03T12:00:00Z"));
    expect(result?.v).toBe(2);
    const view = result as ReportView;
    expect(view.live).toBe(true);
    expect(view.tiles[0]).toEqual({ label: "Fares", value: "$405" });
    expect(view.days[0]?.rides[0]?.title).toBe("Monsey → Lakewood");
    expect(view.days.find(day => day.date === "2026-11-29")?.rides[0]?.notes).toBe("Call 347-555-0100");
    expect(JSON.stringify(view)).not.toContain("Massanger");
  });
});
