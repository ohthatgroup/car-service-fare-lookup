import { rentalDailyRate, rentalRecoveryRate } from "../pricing";
import { rentalOn, type Ledger, type RentalRow } from "../ledger";
import { flagsFor } from "./fixes";
import { dayLabel, rangeLabel } from "./format";
import { route } from "./JobSheet";
import { dateOffset, dayTotals, periodLedger, periodTotals, rentalPayments, rentalTotals, unpaidJobs, workWeekDates, type DayTotals, type Period } from "./totals";
import type { TodayView } from "./TodayScreen";

/** What a report covers: one day, a run of days (a work week keeps its Shabbos times), a rental period, or all time. */
export type ReportRange =
  | { kind: "day"; start: string; end: string }
  | { kind: "period"; start: string | null; end: string | null; period: Period; planned: number | null; title?: string }
  | { kind: "rental"; start: string; end: string; rental: RentalRow };

/** One line of the spreadsheet. Amount is signed (fares in, costs out), so the column adds up to take-home. */
export type ReportLine = { date: string; type: string; description: string; amount: number | null; hours: number | null; paid: number | null; due: number | null };

export type ReportJob = { id: string; date: string; route: string; fare: number | null; paid: number; due: number; minutes: number | null };
export type ReportCost = { label: string; detail: string | null; amount: number };

export type Report = {
  title: string;
  start: string | null;
  end: string | null;
  single: boolean;
  takeHome: number;
  gross: number;
  costs: number;
  car: number;
  hours: number;
  planned: number | null;
  /** What makes take-home an estimate, as the Today screen names it. */
  flags: string[];
  toMatch: number;
  jobs: ReportJob[];
  collect: { route: string; date: string; due: number }[];
  /** Paid for the jobs, and cash that came in; ranges only. */
  money: { paid: number; cash: number } | null;
  costLines: ReportCost[];
  rental: { name: string; recovered: number; paid: number; total: number; rate: number; byDay: boolean } | null;
  receipts: { amount: number; aximote: number } | null;
  lines: ReportLine[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = <T,>(rows: readonly T[], value: (row: T) => number | null | undefined) => rows.reduce((total, row) => total + (Number(value(row)) || 0), 0);
const CATEGORY: Record<string, string> = { toll: "Toll", parking: "Parking", fuel: "Gas", other: "Other" };
const PLURAL: Record<string, string> = { Toll: "Tolls", Parking: "Parking", Gas: "Gas", Other: "Other" };

/** The first day anything counts, for an all-time report's dates: by the day, the car costs from its rental's first day. */
export function firstDate(ledger: Ledger, today: string): string {
  const rentals = ledger.settings.carRecovery === "day" ? ledger.rentals.map(row => row.starts_on) : [];
  const dates = [...[...ledger.jobs, ...ledger.drives, ...ledger.expenses].map(row => row.business_date), ...rentals].filter(Boolean).sort();
  return dates[0] && dates[0] < today ? dates[0] : today;
}

/** The range the Today view on screen covers, with the work week's own times when it's the week. */
export function viewRange(view: TodayView, date: string, ledger: Ledger, week: Period | null): ReportRange {
  if (view === "week") {
    const { start, end } = workWeekDates(date);
    return { kind: "period", start, end, period: week ?? { start, end }, planned: ledger.settings.weeklyHours ?? null };
  }
  if (view === "rental") {
    const rentals = [...ledger.rentals].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
    const rental = rentalOn(rentals, date) ?? [...rentals].reverse().find(row => row.starts_on <= date);
    if (rental) return { kind: "rental", start: rental.starts_on, end: dateOffset(rental.ends_before, -1), rental };
  }
  if (view === "all") {
    const planned = ledger.rentals.reduce((total, rental) => total + rental.planned_hours, 0);
    return { kind: "period", start: null, end: null, period: { start: null, end: null }, planned: planned || null, title: "All time" };
  }
  return { kind: "day", start: date, end: date };
}

/** The range for days picked by hand: one day, a rental period when the days are exactly one, or the days between. */
export function pickedRange(start: string, end: string, ledger: Ledger): ReportRange {
  if (start === end) return { kind: "day", start, end };
  const rental = ledger.rentals.find(row => row.starts_on === start && dateOffset(row.ends_before, -1) === end);
  if (rental) return { kind: "rental", start, end, rental };
  return { kind: "period", start, end, period: { start, end }, planned: null };
}

/** The dates a range shows, for the date fields. */
export function rangeDates(range: ReportRange, ledger: Ledger, today: string): { start: string; end: string } {
  return { start: range.start ?? firstDate(ledger, today), end: range.end ?? today };
}

function title(range: ReportRange): string {
  if (range.kind === "period" && range.title) return range.title;
  const year = (date: string) => date.slice(0, 4);
  if (range.kind === "day") return dayLabel(range.start, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const start = range.start ?? "";
  const end = range.end ?? "";
  return year(start) === year(end) ? rangeLabel(start, end) + ", " + year(end) : dayLabel(start, { month: "short", day: "numeric", year: "numeric" }) + " – " + dayLabel(end, { month: "short", day: "numeric", year: "numeric" });
}

/** The report for a range, figured exactly as the Today screen figures that view. */
export function buildReport(range: ReportRange, ledger: Ledger, today: string): Report {
  const byDay = ledger.settings.carRecovery === "day";
  let days: DayTotals[];
  let jobs: Ledger["jobs"];
  let gross: number;
  let costs: number;
  let car: number;
  let hours: number;
  let missing: string[];
  let flags: string[];
  let planned: number | null;
  let receipts: Report["receipts"] = null;
  let rental: Report["rental"] = null;
  let receiptRows: { date: string; amount: number }[] | null = null;

  if (range.kind === "day") {
    const day = dayTotals(range.start, ledger);
    days = [day];
    ({ jobs, gross, hours, missing } = day);
    costs = day.operatingCost;
    car = day.carCost;
    flags = flagsFor({ missing: day.missing, days, jobs }).map(flag => flag.label);
    planned = ledger.settings.dailyHours ?? null;
  } else if (range.kind === "rental") {
    const totals = rentalTotals(range.rental, ledger, today);
    days = totals.days;
    ({ jobs, gross, hours, missing } = totals);
    costs = totals.costs;
    car = totals.carCost;
    flags = flagsFor({ missing: totals.missing, days, jobs }).map(flag => flag.label);
    planned = range.rental.planned_hours;
    receipts = { amount: totals.receipts, aximote: totals.aximoteFuel };
    if (totals.closed) {
      receiptRows = periodLedger({ start: range.rental.starts_on, end: totals.last }, ledger).ledger.purchases.map(row => ({ date: row.business_date, amount: row.amount }));
    }
    if (range.rental.repayment_required) {
      rental = {
        name: range.rental.vehicle_name ?? "Rental", recovered: car, total: range.rental.fixed_cost, byDay,
        paid: sum(rentalPayments(range.rental, ledger.expenses), row => row.amount),
        rate: byDay ? rentalDailyRate(range.rental) : rentalRecoveryRate(range.rental),
      };
    }
  } else {
    const selected = periodLedger(range.period, ledger);
    const totals = periodTotals(selected);
    days = totals.days;
    ({ jobs, gross, hours, missing } = totals);
    costs = totals.operating;
    car = totals.carCost;
    flags = flagsFor({ missing: totals.missing, days, jobs, uncertainIds: selected.uncertainIds }).map(flag => flag.label);
    planned = range.planned;
  }

  const payments = (id: string) => sum(ledger.payments.filter(row => row.job_id === id), row => row.amount);
  const reportJobs: ReportJob[] = [...jobs]
    .sort((a, b) => b.business_date.localeCompare(a.business_date) || (b.started_at ?? "").localeCompare(a.started_at ?? ""))
    .map(job => {
      const paid = payments(job.id);
      return { id: job.id, date: job.business_date, route: route(job), fare: job.fare, paid, due: job.fare != null && paid < job.fare ? round2(job.fare - paid) : 0, minutes: job.working_minutes };
    });
  const toMatch = days.reduce((n, day) => n + day.unmatched.length, 0);
  const single = range.kind === "day";

  let money: Report["money"] = null;
  if (!single) {
    const ids = new Set(jobs.map(job => job.id));
    const paid = sum(ledger.payments.filter(row => ids.has(row.job_id)), row => row.amount);
    const cash = sum(ledger.payments.filter(row => !!row.received_on && (!range.start || row.received_on >= range.start) && (!range.end || row.received_on <= range.end)), row => row.amount);
    if (paid || cash) money = { paid, cash };
  }

  const lines = reportLines({ days, ledger, receiptRows, byDay, range, today, car, takeHome: gross - costs - car, payments });
  return {
    title: title(range), start: range.start, end: range.end, single,
    takeHome: gross - costs - car, gross, costs, car, hours, planned,
    flags: missing.length || toMatch ? [...flags, ...(toMatch ? [toMatch === 1 ? "1 drive to match" : toMatch + " drives to match"] : [])] : [],
    toMatch, jobs: reportJobs,
    collect: unpaidJobs(jobs, ledger).map(({ job, due }) => ({ route: route(job), date: job.business_date, due })).sort((a, b) => b.date.localeCompare(a.date)),
    money,
    costLines: costLines(days, ledger, single, receiptRows),
    rental, receipts, lines,
  };
}

/** Costs as the day shows them (gas, then each toll or cost), or for a range, each kind added up. */
function costLines(days: readonly DayTotals[], ledger: Ledger, single: boolean, receipts: { amount: number }[] | null): ReportCost[] {
  const day = days[0];
  if (single && day) {
    const lines: ReportCost[] = [];
    if (day.fuelCost || day.manualFuel) lines.push({ label: "Gas", detail: day.fuelConfirmed ? null : "Estimate", amount: round2(day.fuelCost) });
    for (const row of day.expenses) {
      const job = ledger.jobs.find(other => other.id === row.job_id);
      lines.push({ label: CATEGORY[row.category] ?? row.category, detail: job ? route(job) : null, amount: row.amount });
    }
    return lines;
  }
  const totals = new Map<string, number>();
  const gas = receipts ? sum(receipts, row => row.amount) : sum(days, row => row.fuelCost);
  if (gas) totals.set("Gas", gas);
  for (const row of days.flatMap(entry => entry.expenses)) {
    const label = PLURAL[CATEGORY[row.category] ?? ""] ?? row.category;
    totals.set(label, (totals.get(label) ?? 0) + row.amount);
  }
  const estimate = !receipts && days.some(entry => entry.recordedWork && !entry.fuelConfirmed);
  return [...totals].map(([label, amount]) => ({ label, detail: label === "Gas" && estimate ? "Estimate" : label === "Gas" && receipts ? "Receipts" : null, amount: round2(amount) }));
}

/** The car's cost on each day it counts, by the day: each rental day up to today, at its rental's daily rate. */
function carByDay(start: string | null, end: string | null, rentals: readonly RentalRow[], today: string): { date: string; amount: number }[] {
  const out: { date: string; amount: number }[] = [];
  for (const rental of rentals) {
    const last = dateOffset(rental.ends_before, -1);
    const from = start && start > rental.starts_on ? start : rental.starts_on;
    const to = [end ?? today, last, today].sort()[0] as string;
    const rate = rentalDailyRate(rental);
    for (let date = from; date <= to; date = dateOffset(date, 1)) out.push({ date, amount: rate });
  }
  return out;
}

const ORDER = ["Job", "Toll", "Parking", "Gas", "Gas receipt", "Other", "Car"];

function reportLines({ days, ledger, receiptRows, byDay, range, today, car, takeHome, payments }: {
  days: readonly DayTotals[]; ledger: Ledger; receiptRows: { date: string; amount: number }[] | null; byDay: boolean; range: ReportRange; today: string;
  car: number; takeHome: number; payments: (id: string) => number;
}): ReportLine[] {
  const lines: ReportLine[] = [];
  const line = (date: string, type: string, description: string, amount: number | null, extra: Partial<ReportLine> = {}) =>
    lines.push({ date, type, description, amount, hours: null, paid: null, due: null, ...extra });
  for (const day of days) {
    for (const job of day.jobs) {
      const paid = payments(job.id);
      line(job.business_date, "Job", route(job), job.fare, {
        hours: job.working_minutes != null ? round2(job.working_minutes / 60) : null, paid: round2(paid),
        due: job.fare != null ? Math.max(0, round2(job.fare - paid)) : null,
      });
    }
    for (const row of day.expenses) {
      const job = ledger.jobs.find(other => other.id === row.job_id);
      line(row.business_date, CATEGORY[row.category] ?? row.category, job ? route(job) : row.notes ?? "", -row.amount);
    }
    if (!receiptRows && (day.fuelCost || day.manualFuel)) line(day.date, "Gas", day.fuelConfirmed ? "" : "Estimate", -day.fuelCost);
    if (!byDay && day.carCost) line(day.date, "Car", "By the hour", -day.carCost);
  }
  for (const row of receiptRows ?? []) line(row.date, "Gas receipt", "", -row.amount);
  if (byDay && car) {
    for (const entry of carByDay(range.start, range.end, ledger.rentals, today)) line(entry.date, "Car", "By the day", -entry.amount);
  }
  lines.sort((a, b) => a.date.localeCompare(b.date) || ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  // Each amount to the cent; the cents lost to rounding go on the last estimated line, so the column adds up to take-home.
  for (const entry of lines) if (entry.amount != null) entry.amount = round2(entry.amount);
  const off = round2(round2(takeHome) - round2(sum(lines, entry => entry.amount)));
  const last = [...lines].reverse().find(entry => entry.type === "Car" || entry.type === "Gas");
  if (off && last?.amount != null) last.amount = round2(last.amount + off);
  return lines;
}
