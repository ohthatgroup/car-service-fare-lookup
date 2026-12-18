import { rentalDailyRate, rentalRecoveryRate } from "../pricing/reportModel";
import { customerKey, rentalOn, tidyCustomer, type Ledger, type RentalRow } from "../ledger/reportModel";
import { reportFlagLabels } from "./reportFlagLabels";
import { EVERYTHING, type Shows } from "./reportShows";
import { dayLabel, rangeLabel } from "./format";
import { expenseJobIds, route } from "./reportFields";
import { dateOffset, dayTotals, jobDrives, periodLedger, periodTotals, rentalPayments, rentalTotals, unpaidJobs, workWeekDates, type DayTotals, type Period } from "./totals";
export type TodayView = "day" | "week" | "rental" | "all";

/** What a report covers: one day, a run of days (a work week keeps its Shabbos times), a rental period, or all time. */
export type ReportRange =
  | { kind: "day"; start: string; end: string }
  | { kind: "period"; start: string | null; end: string | null; period: Period; planned: number | null; title?: string }
  | { kind: "rental"; start: string; end: string; rental: RentalRow };

/**
 * One row of the spreadsheet: a ride with its fare and what it cost, or a day's costs that belong to no ride. Each
 * row's net adds to the balance, which ends on take-home.
 */
export type ReportRow = {
  date: string; ride: string; jobId: string | null; customer: string | null; income: number | null;
  gas: number; tolls: number; parking: number; other: number; car: number; expenses: number; net: number; balance: number;
};

export type ReportJob = {
  id: string; date: string; route: string; fare: number | null; paid: number; due: number; minutes: number | null;
  /** When it started and ended, and minutes waited; null when not saved. */
  start: string | null; end: string | null; waiting: number | null;
  notes: string | null;
  /** How it was paid, each way once ("Zelle", "Cash"). */
  methods: string[];
};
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
  /** Take-home is an estimate: some figure it needs is missing. */
  estimated: boolean;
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
  rows: ReportRow[];
  /** What the report shows; everything, unless limitReport left some out. */
  shows: Shows;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = <T,>(rows: readonly T[], value: (row: T) => number | null | undefined) => rows.reduce((total, row) => total + (Number(value(row)) || 0), 0);
const CATEGORY: Record<string, string> = { toll: "Toll", parking: "Parking", charging: "Charging", fuel: "Gas", other: "Other" };
const PLURAL: Record<string, string> = { Toll: "Tolls", Parking: "Parking", Charging: "Charging", Gas: "Gas", Other: "Other" };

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

export function reportTitle(range: ReportRange): string {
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
    flags = reportFlagLabels(day.missing);
    planned = ledger.settings.dailyHours ?? null;
  } else if (range.kind === "rental") {
    const totals = rentalTotals(range.rental, ledger, today);
    days = totals.days;
    ({ jobs, gross, hours, missing } = totals);
    costs = totals.costs;
    car = totals.carCost;
    flags = reportFlagLabels(totals.missing);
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
    flags = reportFlagLabels(totals.missing);
    planned = range.planned;
  }

  const payments = (id: string) => sum(ledger.payments.filter(row => row.job_id === id), row => row.amount);
  const reportJobs: ReportJob[] = [...jobs]
    .sort((a, b) => b.business_date.localeCompare(a.business_date) || (b.started_at ?? "").localeCompare(a.started_at ?? ""))
    .map(job => {
      const paid = payments(job.id);
      return {
        id: job.id, date: job.business_date, route: route(job), fare: job.fare, paid, due: job.fare != null && paid < job.fare ? round2(job.fare - paid) : 0, minutes: job.working_minutes,
        start: job.started_at ?? null, end: job.ended_at ?? null, waiting: job.waiting_minutes ?? null, notes: job.notes?.trim() || null,
        methods: paymentMethods(ledger.payments.filter(row => row.job_id === job.id)),
      };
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

  const rows = rideRows({ days, ledger, receipts: receiptRows ? sum(receiptRows, row => row.amount) : null, byDay, range, today, takeHome: gross - costs - car });
  return {
    title: reportTitle(range), start: range.start, end: range.end, single,
    takeHome: gross - costs - car, gross, costs, car, hours, planned, estimated: missing.length > 0,
    flags: missing.length || toMatch ? [...flags, ...(toMatch ? [toMatch === 1 ? "1 drive to match" : toMatch + " drives to match"] : [])] : [],
    toMatch, jobs: reportJobs,
    collect: unpaidJobs(jobs, ledger).map(({ job, due }) => ({ route: route(job), date: job.business_date, due })).sort((a, b) => b.date.localeCompare(a.date)),
    money,
    costLines: costLines(days, ledger, single, receiptRows),
    rental, receipts, rows, shows: EVERYTHING,
  };
}

/** "Zelle", "Cash": how a job was paid, each way once however it was typed. */
function paymentMethods(payments: readonly { method?: string | null }[]): string[] {
  const seen = new Map<string, string>();
  for (const row of payments) {
    const method = row.method?.trim();
    if (method && !seen.has(method.toLowerCase())) seen.set(method.toLowerCase(), method.charAt(0).toUpperCase() + method.slice(1));
  }
  return [...seen.values()];
}

/**
 * The report with what Shows switched off taken out, not just hidden: a PDF, CSV or link made from it has none of it.
 * Without costs there's no take-home and no day's own costs; each ride's net is its fare.
 */
export function limitReport(report: Report, shows: Shows): Report {
  let next: Report = { ...report, shows: { ...shows } };
  const jobs = (change: (job: ReportJob) => Partial<ReportJob>) => { next = { ...next, jobs: next.jobs.map(job => ({ ...job, ...change(job) })) }; };
  if (!shows.fares) {
    next = { ...next, gross: 0, rows: next.rows.map(row => ({ ...row, income: null })) };
    jobs(() => ({ fare: null }));
  }
  if (!shows.paid) {
    next = { ...next, collect: [], money: null };
    jobs(() => ({ paid: 0, due: 0 }));
  }
  if (!shows.times) {
    next = { ...next, hours: 0, planned: null };
    jobs(() => ({ minutes: null, start: null, end: null, waiting: null }));
  }
  if (!shows.notes) jobs(() => ({ notes: null }));
  if (!shows.method) jobs(() => ({ methods: [] }));
  if (!shows.costs) {
    let balance = 0;
    next = {
      ...next, takeHome: 0, costs: 0, car: 0, estimated: false, flags: [], costLines: [], rental: null, receipts: null, toMatch: 0,
      rows: next.rows.filter(row => row.jobId).map(row => {
        balance = round2(balance + (row.income ?? 0));
        return { ...row, gas: 0, tolls: 0, parking: 0, other: 0, car: 0, expenses: 0, net: row.income ?? 0, balance };
      }),
    };
  }
  return next;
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

type Costs = { gas: number; tolls: number; parking: number; other: number; car: number };
const PARTS = ["gas", "tolls", "parking", "other", "car"] as const;
const part = (category: string): keyof Costs => (category === "toll" ? "tolls" : category === "parking" ? "parking" : "other");
const DAY_COSTS = "Day costs";

/**
 * A row for each ride, in the order driven: its fare, the gas of the drives matched to it, the tolls, parking and
 * other costs logged against it, and the car for its hours. What belongs to the day and no ride (gas typed for the
 * day, work drives on no ride, costs logged for the day, the car by the day) goes on the day's own row.
 */
function rideRows({ days, ledger, receipts, byDay, range, today, takeHome }: {
  days: readonly DayTotals[]; ledger: Ledger; receipts: number | null; byDay: boolean; range: ReportRange; today: string; takeHome: number;
}): ReportRow[] {
  type Raw = Costs & { date: string; ride: string; jobId: string | null; customer: string | null; income: number | null; at: string };
  const blank = (date: string, ride: string): Raw => ({ date, ride, jobId: null, customer: null, income: null, at: "\uffff", gas: 0, tolls: 0, parking: 0, other: 0, car: 0 });
  const raw: Raw[] = [];
  const dayRows = new Map<string, Raw>();
  const dayRow = (date: string) => {
    const found = dayRows.get(date);
    if (found) return found;
    const row = blank(date, DAY_COSTS);
    dayRows.set(date, row);
    return row;
  };
  for (const day of days) {
    const onDay = new Set(day.drives.map(drive => drive.id));
    const taken = new Set<string>();
    const gasOf = (id: string, reported: number | null) => {
      const split = day.fuel.filter(row => row.segment_id === id);
      return split.length ? sum(split, row => row.allocated_cost) : (reported ?? 0);
    };
    const carOf = new Map(day.carEntries.map(entry => [entry.job.id, (entry.minutes / 60) * (entry.rate ?? 0)]));
    const rides = new Map<string, Raw>();
    for (const job of day.jobs) {
      const drives = jobDrives(job, ledger.drives).filter(drive => onDay.has(drive.id) && !taken.has(drive.id));
      drives.forEach(drive => taken.add(drive.id));
      const row: Raw = {
        ...blank(day.date, route(job)), jobId: job.id, customer: tidyCustomer(job.customer) || null, income: job.fare,
        at: job.started_at ?? drives.map(drive => drive.started_at).filter(Boolean).sort()[0] ?? job.created_at ?? "",
        gas: day.manualFuel ? 0 : sum(drives, drive => gasOf(drive.id, drive.reported_fuel_cost)),
        car: byDay ? 0 : (carOf.get(job.id) ?? 0),
      };
      rides.set(job.id, row);
      raw.push(row);
    }
    const rest = dayRow(day.date);
    rest.gas += day.fuelCost - sum([...rides.values()], row => row.gas);
    if (!byDay) rest.car += day.carCost - sum([...rides.values()], row => row.car);
    for (const cost of day.expenses) {
      // A cost shared by several rides is split evenly between them.
      const ids = cost.job_id ? [cost.job_id] : cost.job_ids;
      const shared = ids.map(id => rides.get(id)).filter((row): row is Raw => !!row);
      const key = part(cost.category);
      if (shared.length) shared.forEach(row => { row[key] += cost.amount / shared.length; });
      else rest[key] += cost.amount;
    }
  }
  if (byDay) for (const entry of carByDay(range.start, range.end, ledger.rentals, today)) dayRow(entry.date).car += entry.amount;
  // Once a rental period is over its gas receipts replace Aximote's figures: the difference is a row of its own.
  const trueUp = receipts != null && range.end ? { ...blank(range.end, "Gas receipts"), gas: receipts - sum(days, day => day.fuelCost) } : null;
  raw.push(...[...dayRows.values()].filter(row => PARTS.some(key => Math.abs(row[key]) >= 0.005)));
  raw.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  if (trueUp && Math.abs(trueUp.gas) >= 0.005) raw.push(trueUp);

  const rows = raw.map(row => ({ ...row, ...Object.fromEntries(PARTS.map(key => [key, round2(row[key])])) as Costs }));
  // The cents lost to rounding go on the last car share (an hours split, not a figure off a receipt), else the last cost
  // of any kind (a shared toll's split), so the balance ends exactly on take-home.
  const off = round2(round2(takeHome) - sum(rows, row => (row.income ?? 0) - sum(PARTS, key => row[key])));
  const backwards = [...rows].reverse();
  const order: (keyof Costs)[] = ["car", "gas", "tolls", "parking", "other"];
  for (const key of off ? order : []) {
    const last = backwards.find(row => row[key]);
    if (!last) continue;
    last[key] = round2(last[key] - off);
    break;
  }
  let balance = 0;
  return rows.map(({ date, ride, jobId, customer, income, ...costs }) => {
    const expenses = round2(sum(PARTS, key => costs[key]));
    const net = round2((income ?? 0) - expenses);
    balance = round2(balance + net);
    return { date, ride, jobId, customer, income, gas: costs.gas, tolls: costs.tolls, parking: costs.parking, other: costs.other, car: costs.car, expenses, net, balance };
  });
}

/**
 * The ledger as some customers' rides alone, for a report of just them: their jobs, the drives and gas on those jobs,
 * the tolls and parking for them (a cost shared with other rides by its share), and their payments. Costs that belong
 * to no ride (a day's own costs, gas receipts, rental payments) stay out, and the car counts by each ride's hours.
 * Customers are named by customerKey; "" stands for rides with no customer.
 */
export function customersLedger(ledger: Ledger, keys: ReadonlySet<string>): Ledger {
  const jobs = ledger.jobs.filter(job => keys.has(customerKey(job.customer)));
  const ids = new Set(jobs.map(job => job.id));
  const linked = new Set(jobs.flatMap(job => job.drive_ids ?? []));
  // A drive a picked job took over through drive_ids may still name its old job; it's named for the picked job, so a period keeps it.
  const drives = ledger.drives.filter(drive => linked.has(drive.id) || (drive.job_id != null && ids.has(drive.job_id)))
    .map(drive => (drive.job_id && !ids.has(drive.job_id) ? { ...drive, job_id: jobs.find(job => job.drive_ids?.includes(drive.id))?.id ?? null } : drive));
  const driveIds = new Set(drives.map(drive => drive.id));
  const expenses = ledger.expenses.flatMap(row => {
    const all = expenseJobIds(row);
    const kept = all.filter(id => ids.has(id));
    return kept.length ? [{ ...row, amount: (row.amount * kept.length) / all.length, job_id: kept.length === 1 ? (kept[0] ?? null) : null, job_ids: kept }] : [];
  });
  return {
    ...ledger, settings: { ...ledger.settings, carRecovery: "hour" }, jobs, drives, expenses,
    allocations: ledger.allocations.filter(row => driveIds.has(row.segment_id)),
    payments: ledger.payments.filter(row => ids.has(row.job_id)),
    purchases: [],
  };
}

/** A range for a customers' report: a rental period's dates as plain days, since the rental's own figures aren't theirs. */
export function customersRange(range: ReportRange): ReportRange {
  return range.kind === "rental" ? { kind: "period", start: range.start, end: range.end, period: { start: range.start, end: range.end }, planned: null } : range;
}
