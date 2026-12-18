import { z } from "zod";
import { money } from "../../lib/money";
import { rentalDailyRate, rentalRecoveryRate } from "../pricing/reportModel";
import { customerKey, tidyCustomer, type Ledger } from "../ledger/reportModel";
import { clockLabel, dayLabel, hoursLabel } from "./format";
import { buildReport, customersLedger, customersRange, reportTitle, type ReportRange } from "./report";
import { expenseJobIds } from "./reportFields";
import { groupOn, Picks, shows, type Item } from "./reportPicks";
import { dateOffset, jobDrives, MANUAL_FUEL, rentalPayments, RENTAL_PAYMENT } from "./totals";

const text = (max: number) => z.string().max(max);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Line = z.object({ label: text(300), detail: text(80).nullable() });
export type ViewLine = z.infer<typeof Line>;

/**
 * A report as picked: only what the picks show, already worded, so a PDF, the screen, a link and a spreadsheet all
 * carry the same and nothing else. A link keeps it in fl2_report_shares.snapshot as version 2.
 */
export const ReportView = z.object({
  v: z.literal(2),
  made: z.string().datetime(),
  live: z.boolean().optional(),
  title: text(120),
  start: date.nullable(),
  end: date.nullable(),
  picks: Picks,
  /** The figures at the top, two to a row: Fares total, Hours worked, Paid, Still due, Costs total, Take-home. */
  tiles: z.array(z.object({ label: text(40), value: text(40) })).max(12),
  car: z.array(Line).max(200),
  /** Rides by day, newest first; one group with no day when the date isn't shown. */
  days: z.array(z.object({
    date: date.nullable(),
    rides: z.array(z.object({ title: text(600), facts: z.array(text(120)).max(20), fare: text(40).nullable(), lines: z.array(Line).max(200), notes: text(8000).nullable() })).max(2000),
  })).max(2000),
  /** What belongs to no ride shown: payments and costs when rides are off, gas receipts and estimates, a day's own costs. */
  sections: z.array(z.object({ title: text(40), lines: z.array(Line).max(2000) })).max(10),
  /** The spreadsheet's rows, a ride a row, with only the columns picked. */
  table: z.object({ columns: z.array(text(40)).max(40), rows: z.array(z.array(z.union([text(8000), z.number(), z.null()])).max(40)).max(5000) }),
});
export type ReportView = z.infer<typeof ReportView>;

type CostKind = "tolls" | "parking" | "charging" | "other";
const KIND: Record<string, CostKind> = { toll: "tolls", parking: "parking", charging: "charging", other: "other" };
const KIND_LABEL: Record<CostKind, string> = { tolls: "Toll", parking: "Parking", charging: "Charging", other: "Other" };
const DRIVE_KIND: Record<string, string> = { pickup: "To pickup", passenger: "With passenger", empty_return: "Empty back", business_other: "Other work", waiting: "Waiting", unclassified: "Unsorted" };
const SOURCE: Record<string, string> = { manual: "Typed in", whatsapp: "WhatsApp", user_reconciliation: "Typed in", legacy_calculator: "Old app" };
const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = <T,>(rows: readonly T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
const miles = (n: number) => Math.round(n * 10) / 10 + " mi";
const day = (value: string) => dayLabel(value, { month: "short", day: "numeric" });

/** A toll's name as E-Z Pass gives it ("Bronx-Whitestone Bridge 9:13:29 PM"), or none. */
function tollName(notes: string | null, source: string): string | null {
  if (source !== "ezpass" || !notes) return null;
  return notes.split(/[\n,]/)[0]?.trim().slice(0, 80) || null;
}

/** The report the picks make, for a range and all customers or the ones chosen. */
export function buildView(range: ReportRange, ledger: Ledger, today: string, picks: Picks, chosen: ReadonlySet<string> | null, customersName: string | null, made = new Date()): ReportView {
  const on = (item: Item) => shows(picks, item);
  const scoped = chosen ? customersLedger(ledger, chosen) : ledger;
  const report = chosen ? buildReport(customersRange(range), scoped, today) : buildReport(range, ledger, today);
  const start = range.start;
  const end = range.end;
  const inRange = (value: string) => (!start || value >= start) && (!end || value <= end);
  const jobs = scoped.jobs
    .filter(job => inRange(job.business_date) && (job.status === "completed" || (job.status === "cancelled" && on("status"))))
    .sort((a, b) => b.business_date.localeCompare(a.business_date) || (b.started_at ?? b.created_at ?? "").localeCompare(a.started_at ?? a.created_at ?? ""));
  const completed = jobs.filter(job => job.status === "completed");
  const costOn = (kind: CostKind) => on(kind);

  // Each ride with what it was paid and what it cost; a cost shared by rides counts its even share on each.
  const rides = jobs.map(job => {
    const payments = scoped.payments.filter(row => row.job_id === job.id).sort((a, b) => (a.received_on ?? "").localeCompare(b.received_on ?? ""));
    const paid = sum(payments, row => row.amount);
    const fare = job.status === "completed" ? job.fare : null;
    const costs = scoped.expenses
      .filter(row => row.source !== MANUAL_FUEL && row.source !== RENTAL_PAYMENT && row.amount && expenseJobIds(row).includes(job.id))
      .map(row => ({ kind: KIND[row.category] ?? "other", amount: round2(row.amount / Math.max(1, expenseJobIds(row).length)), name: tollName(row.notes, row.source) }));
    const drives = jobDrives(job, scoped.drives);
    const gas = drives.reduce((total, drive) => {
      const split = scoped.allocations.filter(row => row.segment_id === drive.id);
      return total + (split.length ? sum(split, row => row.allocated_cost) : (drive.reported_fuel_cost ?? 0));
    }, 0);
    const kinds = new Map<string, number>();
    for (const drive of drives) kinds.set(drive.category, (kinds.get(drive.category) ?? 0) + (drive.distance_mi ?? 0));
    return {
      job, payments, paid, fare, costs, gas: round2(gas), kinds,
      due: fare != null && paid < fare ? round2(fare - paid) : 0,
      over: fare != null && paid > fare ? round2(paid - fare) : 0,
      miles: sum(drives, drive => drive.distance_mi ?? 0),
    };
  });

  // Gas, once: receipts when they show, else the day estimates, else each drive's figure.
  const outside = !chosen;
  const receipts = outside ? scoped.purchases.filter(row => inRange(row.business_date)).sort((a, b) => a.business_date.localeCompare(b.business_date)) : [];
  const estimates = outside ? scoped.expenses.filter(row => row.source === MANUAL_FUEL && row.amount && inRange(row.business_date)).sort((a, b) => a.business_date.localeCompare(b.business_date)) : [];
  const dayCosts = outside ? scoped.expenses.filter(row => row.source !== MANUAL_FUEL && row.source !== RENTAL_PAYMENT && row.amount && !expenseJobIds(row).length && inRange(row.business_date)) : [];
  const gasTotal = on("gasReceipts") ? sum(receipts, row => row.amount) : on("gasEstimates") ? sum(estimates, row => row.amount) : on("gasPerDrive") ? sum(rides, ride => ride.gas) : 0;
  const costsTotal = round2(gasTotal
    + sum(rides, ride => sum(ride.costs.filter(cost => costOn(cost.kind)), cost => cost.amount))
    + sum(dayCosts.filter(row => costOn(KIND[row.category] ?? "other")), row => row.amount));

  const tiles: ReportView["tiles"] = [];
  if (on("faresTotal")) tiles.push({ label: "Fares", value: money(sum(completed, job => job.fare ?? 0)) });
  if (on("hoursWorked")) tiles.push({ label: "Hours worked", value: hoursLabel(report.hours) });
  if (on("paid")) tiles.push({ label: "Paid", value: money(sum(rides, ride => ride.paid)) });
  if (on("due")) tiles.push({ label: "Still due", value: money(sum(rides, ride => ride.due)) });
  if (on("over")) tiles.push({ label: "Paid over", value: money(sum(rides, ride => ride.over)) });
  if (on("costsTotal")) tiles.push({ label: "Costs", value: money(costsTotal) });
  if (on("takeHome")) tiles.push({ label: "Take-home", value: money(report.takeHome) });
  if (on("perHour")) tiles.push({ label: "Per hour", value: report.hours > 0 ? money(report.takeHome / report.hours) : "None" });

  const car: ViewLine[] = [];
  if (groupOn(picks, "car")) {
    const rentals = ledger.rentals.filter(rental => (!end || rental.starts_on <= end) && (!start || dateOffset(rental.ends_before, -1) >= start));
    for (const rental of rentals) {
      const period = day(rental.starts_on) + " – " + day(dateOffset(rental.ends_before, -1));
      const byDay = ledger.settings.carRecovery === "day";
      if (on("rentalCost")) car.push({ label: "Rental cost, " + period, detail: money(rental.fixed_cost) });
      if (on("carPerHour")) car.push(byDay ? { label: "Car cost per day", detail: money(rentalDailyRate(rental)) } : { label: "Car cost per hour", detail: money(rentalRecoveryRate(rental)) });
      if (on("plannedHours")) car.push({ label: "Planned hours", detail: hoursLabel(rental.planned_hours) });
      if (on("rentalPayments")) {
        const paidBack = rentalPayments(rental, ledger.expenses);
        if (paidBack.length) for (const row of paidBack) car.push({ label: "Rental payment, " + day(row.business_date), detail: money(row.amount) });
        else car.push({ label: "Rental payments", detail: "None saved" });
      }
    }
  }

  const payLine = (row: (typeof rides)[number]["payments"][number]): ViewLine | null => {
    const label = ["Paid", on("received") && row.received_on ? day(row.received_on) : null, on("method") && row.method ? row.method.charAt(0).toUpperCase() + row.method.slice(1) : null].filter(Boolean).join(" · ");
    if (!on("amount") && label === "Paid") return null;
    return { label, detail: on("amount") ? money(row.amount) : null };
  };
  const costLines = (ride: (typeof rides)[number]): ViewLine[] => [
    ...ride.costs.filter(cost => costOn(cost.kind)).map(cost => ({ label: [KIND_LABEL[cost.kind], cost.name].filter(Boolean).join(" · "), detail: money(cost.amount) })),
    ...(on("gasPerDrive") && ride.gas ? [{ label: "Gas", detail: money(ride.gas) }] : []),
  ];

  const ridesOn = groupOn(picks, "rides");
  const rideViews = rides.map(ride => {
    const { job } = ride;
    const title = [on("pickup") ? job.pickup : null, on("dropoff") ? job.destination : null].filter(Boolean).join(" → ") || "Ride";
    const facts = [
      on("customer") ? tidyCustomer(job.customer) || null : null,
      on("start") && job.started_at ? clockLabel(job.started_at) + (on("end") && job.ended_at ? " – " + clockLabel(job.ended_at) : "") : on("end") && job.ended_at ? "Ended " + clockLabel(job.ended_at) : null,
      on("working") && job.working_minutes != null ? "Working " + hoursLabel(job.working_minutes / 60) : null,
      on("driving") && job.driving_minutes != null ? "Driving " + hoursLabel(job.driving_minutes / 60) : null,
      on("waiting") && job.waiting_minutes ? "Waiting " + hoursLabel(job.waiting_minutes / 60) : null,
      on("miles") && ride.miles ? miles(ride.miles) : null,
      ...(on("driveKind") ? [...ride.kinds].filter(([, value]) => value).map(([kind, value]) => (DRIVE_KIND[kind] ?? kind) + " " + miles(value)) : []),
      on("source") && job.source ? SOURCE[job.source] ?? job.source : null,
      job.status === "cancelled" ? "Cancelled" : null,
    ].filter((fact): fact is string => !!fact);
    const lines = [
      ...ride.payments.map(payLine).filter((line): line is ViewLine => !!line),
      ...(on("due") && ride.due ? [{ label: "Still due", detail: money(ride.due) }] : []),
      ...(on("over") && ride.over ? [{ label: "Paid over", detail: money(ride.over) }] : []),
      ...costLines(ride),
    ];
    return { date: job.business_date, title, facts, fare: on("fare") ? (ride.fare != null ? money(ride.fare) : job.status === "cancelled" ? null : "No fare") : null, lines, notes: on("notes") ? job.notes?.trim() || null : null };
  });
  const days: ReportView["days"] = [];
  if (ridesOn) {
    for (const ride of rideViews) {
      const key = on("date") ? ride.date : null;
      const last = days[days.length - 1];
      const entry = { title: ride.title, facts: ride.facts, fare: ride.fare, lines: ride.lines, notes: ride.notes };
      if (last && last.date === key) last.rides.push(entry);
      else days.push({ date: key, rides: [entry] });
    }
  }

  const sections: ReportView["sections"] = [];
  if (!ridesOn) {
    const pays = rides.flatMap(ride => ride.payments.map(row => ({ date: row.received_on ?? ride.job.business_date, line: payLine(row) })))
      .filter((entry): entry is { date: string; line: ViewLine } => !!entry.line).sort((a, b) => a.date.localeCompare(b.date)).map(entry => entry.line);
    if (pays.length) sections.push({ title: "Payments", lines: pays });
    const costs = rides.flatMap(ride => costLines(ride).map(line => ({ ...line, label: day(ride.job.business_date) + " · " + line.label })));
    if (costs.length) sections.push({ title: "Ride costs", lines: costs });
  }
  const dayLines = dayCosts.filter(row => costOn(KIND[row.category] ?? "other"))
    .map(row => ({ label: day(row.business_date) + " · " + KIND_LABEL[KIND[row.category] ?? "other"], detail: money(row.amount) }));
  if (dayLines.length) sections.push({ title: "Day costs", lines: dayLines });
  if (on("gasReceipts") && receipts.length) sections.push({ title: "Gas receipts", lines: receipts.map(row => ({ label: day(row.business_date), detail: money(row.amount) })) });
  if (on("gasEstimates") && estimates.length) sections.push({ title: "Gas estimates", lines: estimates.map(row => ({ label: day(row.business_date), detail: money(row.amount) })) });

  // The spreadsheet: a ride a row, a column for each item picked that a ride has.
  const columns: { name: string; item: Item | null; value: (ride: (typeof rides)[number]) => string | number | null }[] = [
    { name: "Date", item: "date", value: ride => ride.job.business_date },
    { name: "Pickup", item: "pickup", value: ride => ride.job.pickup },
    { name: "Drop-off", item: "dropoff", value: ride => ride.job.destination },
    { name: "Customer", item: "customer", value: ride => tidyCustomer(ride.job.customer) || null },
    { name: "Start time", item: "start", value: ride => (ride.job.started_at ? clockLabel(ride.job.started_at) : null) },
    { name: "End time", item: "end", value: ride => (ride.job.ended_at ? clockLabel(ride.job.ended_at) : null) },
    { name: "Working minutes", item: "working", value: ride => ride.job.working_minutes },
    { name: "Driving minutes", item: "driving", value: ride => ride.job.driving_minutes },
    { name: "Waiting minutes", item: "waiting", value: ride => ride.job.waiting_minutes || null },
    { name: "Miles", item: "miles", value: ride => (ride.miles ? round2(ride.miles) : null) },
    { name: "Cancelled", item: "status", value: ride => (ride.job.status === "cancelled" ? "Cancelled" : null) },
    { name: "Where it came from", item: "source", value: ride => (ride.job.source ? SOURCE[ride.job.source] ?? ride.job.source : null) },
    { name: "Fare", item: "fare", value: ride => ride.fare },
    { name: "Paid", item: "paid", value: ride => (ride.payments.length ? round2(ride.paid) : null) },
    { name: "Still due", item: "due", value: ride => ride.due || null },
    { name: "Paid over", item: "over", value: ride => ride.over || null },
    { name: "Tolls", item: "tolls", value: ride => round2(sum(ride.costs.filter(cost => cost.kind === "tolls"), cost => cost.amount)) || null },
    { name: "Parking", item: "parking", value: ride => round2(sum(ride.costs.filter(cost => cost.kind === "parking"), cost => cost.amount)) || null },
    { name: "Charging", item: "charging", value: ride => round2(sum(ride.costs.filter(cost => cost.kind === "charging"), cost => cost.amount)) || null },
    { name: "Other", item: "other", value: ride => round2(sum(ride.costs.filter(cost => cost.kind === "other"), cost => cost.amount)) || null },
    { name: "Gas", item: "gasPerDrive", value: ride => ride.gas || null },
    { name: "Notes", item: "notes", value: ride => ride.job.notes?.trim() || null },
  ];
  const shown = ridesOn ? columns.filter(column => !column.item || on(column.item)) : [];
  // Without rides, the spreadsheet lists what the report lists: each payment and cost on its own line.
  const table = shown.length
    ? { columns: shown.map(column => column.name), rows: rides.map(ride => shown.map(column => column.value(ride))) }
    : { columns: ["Section", "Item", "Amount"], rows: sections.flatMap(section => section.lines.map(line => [section.title, line.label, line.detail])) };

  const title = (reportTitle(range) + (customersName ? " · " + customersName : "")).slice(0, 120);
  return { v: 2, made: made.toISOString(), title, start, end, picks, tiles, car, days, sections, table };
}

/** The view's customer names for the title: one name, or how many. */
export function viewCustomers(ledger: Ledger, chosen: ReadonlySet<string> | null): string | null {
  if (!chosen) return null;
  if (chosen.size !== 1) return chosen.size + " customers";
  const key = [...chosen][0];
  return key ? tidyCustomer(ledger.jobs.find(job => customerKey(job.customer) === key)?.customer) || null : "No customer";
}

/** A cell as a spreadsheet reads it: quoted when it must be, and never read as a formula. */
function cell(value: string | number | null): string {
  if (value == null) return "";
  if (typeof value === "number") return value.toFixed(2);
  const safe = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

export function viewCsv(view: ReportView): string {
  // The byte-order mark makes Excel read the arrows in routes as written.
  return "\uFEFF" + [view.table.columns.map(cell).join(","), ...view.table.rows.map(row => row.map(cell).join(","))].join("\r\n") + "\r\n";
}

