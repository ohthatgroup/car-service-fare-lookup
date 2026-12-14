// Take-home, hours and costs for a day or a period, ported from the old app (tdDay, homePeriodLedger,
// homePeriodTotals, unpaidTrips). tests/unit/today.parity.test.ts checks these against
// the old app's own answers. One change, by the owner's decision: take-home is always given, with the
// parts that are estimates or missing listed, instead of staying blank until every part is confirmed. So a job
// or drive on the week's first or last day with no time to place it is counted by its date (no one works over
// Shabbos, which is where the week turns) and marks the week as an estimate, where the old app left it out. A job
// with no start time and no drives is placed by when it was logged, when that was the same day.
import { rentalDays, rentalRecoveryRate, round2 } from "../pricing/reportModel";
import { rentalOn, todayNY, workDay, type DriveRow, type ExpenseRow, type JobRow, type Ledger, type PurchaseRow, type RentalRow } from "../ledger/reportModel";

export const MANUAL_FUEL = "manual_day_fuel";
export const RENTAL_PAYMENT = "rental_payment";

const sum = <T>(rows: readonly T[], value: (row: T) => number | null | undefined) => rows.reduce((total, row) => total + Number(value(row) ?? 0), 0);

export const isCarTrip = (drive: DriveRow) => drive.source === "aximote" || drive.source === "manual_car_trip";
/** Aximote API trips time the whole stop, not only the drive. */
export const hasElapsedTime = (drive: DriveRow) => drive.source === "aximote" && !!drive.source_key?.startsWith("api:");

/** The drives a job used: by drive_ids on newer jobs, by the drive's job_id on older ones. */
export function jobDrives(job: JobRow, drives: readonly DriveRow[]): DriveRow[] {
  return drives.filter(drive => isCarTrip(drive) && drive.category !== "personal"
    && (job.drive_ids ? job.drive_ids.includes(drive.id) : drive.job_id === job.id));
}

/** A drive that still needs a job or a category. */
export function driveNeedsMatch(drive: DriveRow, jobs: readonly JobRow[]): boolean {
  if (jobs.some(job => job.status === "completed" && job.drive_ids?.includes(drive.id))) return false;
  return drive.category === "unclassified" || (!drive.job_id && ["pickup", "passenger", "waiting", "empty_return"].includes(drive.category));
}

/** The car's hourly cost for a job: the rate stamped on it, or its rental period's. */
export function jobCarRate(job: JobRow, rentals: readonly RentalRow[]): number | null {
  if (job.rental_hourly_snapshot != null) return job.rental_hourly_snapshot;
  const rental = rentalOn(rentals, job.business_date);
  return rental ? rentalRecoveryRate(rental) : null;
}

/** Working minutes per job, without counting a drive twice when two jobs share it. */
function workEntries(jobs: readonly JobRow[], drives: readonly DriveRow[], rentals: readonly RentalRow[]) {
  const seen = new Set<string>();
  return jobs.map(job => {
    const shared = jobDrives(job, drives).reduce((minutes, drive) => {
      const repeat = seen.has(drive.id);
      seen.add(drive.id);
      return minutes + (repeat && !hasElapsedTime(drive) ? (drive.duration_minutes ?? 0) : 0);
    }, 0);
    return { job, rate: jobCarRate(job, rentals), minutes: (job.working_minutes ?? 0) - shared };
  });
}

export type Missing = "fares" | "hours" | "rental" | "fuel" | "drives" | "times";

/**
 * The car's cost between two days when it's counted by the day: every rental day in the range up to today, at its
 * rental's daily rate, worked or not. A whole week comes to the week's share of the rental. No start or end: every
 * rental day so far.
 */
export function carCostByDay(start: string | null, end: string | null, rentals: readonly RentalRow[], today = todayNY()): number {
  let total = 0;
  for (const rental of rentals) {
    const last = dateOffset(rental.ends_before, -1);
    const from = start && start > rental.starts_on ? start : rental.starts_on;
    const to = [end ?? today, last, today].sort()[0] as string;
    if (to < from) continue;
    const days = Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86_400_000) + 1;
    total += (days * Number(rental.fixed_cost)) / rentalDays(rental);
  }
  return round2(total);
}

export type DayTotals = ReturnType<typeof dayTotals>;

export function dayTotals(date: string, ledger: Ledger) {
  const jobs = ledger.jobs.filter(job => job.business_date === date && job.status === "completed");
  const jobIds = new Set(jobs.map(job => job.id));
  const belongsToDay = (row: { job_id: string | null; business_date: string }) => (row.job_id ? jobIds.has(row.job_id) : row.business_date === date);
  const linked = new Set(jobs.flatMap(job => job.drive_ids ?? []));
  const drives = ledger.drives.filter(row => row.category !== "personal" && (linked.has(row.id) || (belongsToDay(row) && row.category !== "unclassified")));
  const expenses = ledger.expenses.filter(row => belongsToDay(row) && row.source !== MANUAL_FUEL && row.source !== RENTAL_PAYMENT);
  const manualFuel = ledger.expenses.find(row => row.business_date === date && row.source === MANUAL_FUEL) ?? null;
  const driveIds = new Set(drives.map(row => row.id));
  const fuel = ledger.allocations.filter(row => driveIds.has(row.segment_id));
  const estimated = drives.filter(drive => !fuel.some(row => row.segment_id === drive.id));
  const fuelCost = manualFuel ? manualFuel.amount : sum(fuel, row => row.allocated_cost) + sum(estimated, row => row.reported_fuel_cost);
  // Aximote's own figure for the day's drives, whatever was typed or split from receipts: what receipts are checked against.
  const aximoteFuel = sum(drives, drive => drive.reported_fuel_cost);
  // Gas is known once every drive has a figure: Aximote's for the drive, or a receipt split across it. Gas typed for the day replaces both.
  // A day's receipts can't be matched to its drives (a fill-up lasts days), so they check Aximote per rental period instead.
  const fuelConfirmed = manualFuel ? manualFuel.review_state === "confirmed"
    : drives.length > 0 && drives.every(drive => drive.reported_fuel_cost != null || fuel.some(row => row.segment_id === drive.id));
  const gross = sum(jobs, job => job.fare);
  const entries = workEntries(jobs, ledger.drives, ledger.rentals);
  const hours = sum(entries, entry => Math.max(0, entry.minutes)) / 60;
  const completeTime = jobs.every(job => job.working_minutes != null);
  const completeFare = jobs.every(job => job.fare != null);
  const noRental = ledger.settings.carRecovery === "day"
    ? jobs.length > 0 && !rentalOn(ledger.rentals, date)
    : jobs.some(job => jobCarRate(job, ledger.rentals) == null);
  const rentalKnown = completeTime && !noRental;
  const recordedWork = jobs.length > 0 || drives.length > 0;
  const unmatched = ledger.drives.filter(row => belongsToDay(row) && driveNeedsMatch(row, ledger.jobs));
  const byDay = ledger.settings.carRecovery === "day";
  const carCost = byDay ? carCostByDay(date, date, ledger.rentals) : sum(entries, entry => (entry.minutes / 60) * (entry.rate ?? 0));
  const operatingCost = sum(expenses, row => row.amount) + fuelCost;
  const missing: Missing[] = [];
  if (!completeFare) missing.push("fares");
  if (!completeTime) missing.push("hours");
  if (noRental) missing.push("rental");
  if (recordedWork && !fuelConfirmed) missing.push("fuel");
  if (unmatched.length) missing.push("drives");
  return {
    date, jobs, drives, expenses, fuel, manualFuel, fuelCost, aximoteFuel, fuelConfirmed, operatingCost, gross, hours, completeTime, completeFare,
    rentalKnown, recordedWork, unmatched, carCost, carEntries: entries,
    /** Always given: fares in, less gas, tolls, other costs and the car (by the hour worked, or by the day). */
    takeHome: gross - operatingCost - carCost,
    /** What makes take-home an estimate. Empty means every part is recorded and confirmed. */
    missing,
    miles: sum(drives, row => row.distance_mi),
  };
}

export type Period = { start: string | null; end: string | null; opens?: number | null; closes?: number | null };

/** The rows that fall in a period. A work week opens at Saturday nightfall and closes at Friday candle lighting. */
/** When a job was logged, if that was on its own day (a job is logged when it's done). Older imported rows don't qualify. */
function loggedThatDay(job: { business_date: string; created_at: string | null }) {
  return job.created_at && workDay(new Date(job.created_at)) === job.business_date ? job.created_at : undefined;
}

export function periodLedger(period: Period, ledger: Ledger) {
  const { start, end, opens, closes } = period;
  const uncertain: { id: string }[] = [];
  const inRange = (date: string | null | undefined) => !!date && (!start || date >= start) && (!end || date <= end);
  const included = (date: string, timestamp: string | null | undefined, counts = true, row: { id: string } | null = null) => {
    if (!inRange(date)) return false;
    if (opens == null || closes == null || (date !== start && date !== end)) return true;
    const time = Date.parse(timestamp ?? "");
    if (Number.isFinite(time)) return time >= opens && time < closes;
    if (counts && row) uncertain.push(row);
    return counts;
  };
  const firstDrive = new Map<string, string>();
  if (opens != null) {
    for (const row of ledger.drives) {
      if (!row.job_id || !row.started_at || row.category === "personal") continue;
      const old = firstDrive.get(row.job_id);
      if (!old || Date.parse(row.started_at) < Date.parse(old)) firstDrive.set(row.job_id, row.started_at);
    }
  }
  const jobs = ledger.jobs.filter(row => {
    if (row.status === "cancelled" || !inRange(row.business_date)) return false;
    if (opens == null || (row.business_date !== start && row.business_date !== end)) return true;
    const timestamp = row.started_at ?? jobDrives(row, ledger.drives).map(drive => drive.started_at).filter(Boolean).sort()[0] ?? firstDrive.get(row.id)
      ?? loggedThatDay(row);
    return included(row.business_date, timestamp, row.status === "completed", row);
  });
  const jobIds = new Set(jobs.map(job => job.id));
  const drives = ledger.drives.filter(row => (row.job_id ? jobIds.has(row.job_id) : row.category !== "personal" && included(row.business_date, row.started_at, true, row)));
  const expenses = ledger.expenses.filter(row => row.source !== RENTAL_PAYMENT && (row.job_id ? jobIds.has(row.job_id) : inRange(row.business_date)));
  const purchases = ledger.purchases.filter(row => (row.purchased_at ? included(row.business_date, row.purchased_at, false) : inRange(row.business_date)));
  return { ledger: { ...ledger, jobs, drives, expenses, purchases }, period, uncertain: uncertain.length, uncertainIds: new Set(uncertain.map(row => row.id)) };
}

export function periodTotals({ ledger, uncertain, period }: ReturnType<typeof periodLedger>) {
  const completed = ledger.jobs.filter(job => job.status === "completed");
  const dates = [...new Set([...completed, ...ledger.expenses, ...ledger.drives.filter(row => !row.job_id)].map(row => row.business_date))];
  const days = dates.map(date => dayTotals(date, ledger));
  const gross = sum(completed, job => job.fare);
  const hours = sum(days, day => day.hours);
  const operating = sum(days, day => day.operatingCost);
  const fuelEstimate = sum(days, day => day.fuelCost);
  const aximoteFuel = sum(days, day => day.aximoteFuel);
  // By the day, the car costs every rental day in the period, worked or not.
  const carCost = ledger.settings.carRecovery === "day" ? carCostByDay(period.start, period.end, ledger.rentals) : sum(days, day => day.carCost);
  const missing = [...new Set(days.flatMap(day => day.missing))];
  if (uncertain) missing.push("times");
  return {
    jobs: completed, days, gross, hours, operating, fuelEstimate, aximoteFuel, carCost,
    completeTime: !uncertain && completed.every(job => job.working_minutes != null),
    completeFare: completed.every(job => job.fare != null),
    rentalKnown: days.every(day => day.rentalKnown),
    takeHome: gross - operating - carCost,
    missing,
    receipts: sum(ledger.purchases as PurchaseRow[], row => row.amount),
  };
}

/**
 * A rental period's totals. Once it's over, its gas receipts true up the Aximote estimate: they replace it in the
 * costs, and an estimated gas figure no longer makes take-home an estimate.
 */
export function rentalTotals(rental: RentalRow, ledger: Ledger, today: string) {
  const last = dateOffset(rental.ends_before, -1);
  const totals = periodTotals(periodLedger({ start: rental.starts_on, end: last }, ledger));
  const closed = today >= rental.ends_before && totals.receipts > 0;
  const costs = closed ? totals.operating - totals.fuelEstimate + totals.receipts : totals.operating;
  const missing = closed ? totals.missing.filter(part => part !== "fuel") : totals.missing;
  const days = closed ? totals.days.map(day => ({ ...day, missing: day.missing.filter(part => part !== "fuel") })) : totals.days;
  return { ...totals, last, closed, costs, missing, days, takeHome: totals.gross - costs - totals.carCost };
}

/** Rental payments made toward one rental. */
export function rentalPayments(rental: RentalRow, expenses: readonly ExpenseRow[]): ExpenseRow[] {
  return expenses.filter(row => row.source === RENTAL_PAYMENT && row.notes === rental.id);
}

/** Jobs with money still to collect. */
export function unpaidJobs(jobs: readonly JobRow[], ledger: Ledger) {
  return jobs
    .filter(job => job.status === "completed" && job.fare != null)
    .map(job => {
      const payments = ledger.payments.filter(payment => payment.job_id === job.id);
      return { job, payments, due: round2((job.fare ?? 0) - sum(payments, row => row.amount)) };
    })
    .filter(entry => entry.due > 0);
}

export function dateOffset(date: string, days: number): string {
  const day = new Date(date + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The work week around a date: Saturday to Friday. */
export function workWeekDates(date: string): { start: string; end: string } {
  const weekday = new Date(date + "T12:00:00Z").getUTCDay();
  const start = dateOffset(date, -((weekday + 1) % 7));
  return { start, end: dateOffset(start, 6) };
}
