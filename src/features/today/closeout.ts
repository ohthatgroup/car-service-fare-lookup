// Closing out a day, as the old app's day review did: every job has its fare and time, every drive has its
// job, and the day's drives add up to what Aximote recorded. The review is kept in fl2_reconciliations with a
// snapshot of the day's driving, so a later change to it reopens the day.
import type { DriveRow, JobRow, Ledger, ReconciliationRow } from "../ledger";
import { driveNeedsMatch, isCarTrip, jobDrives } from "./totals";

export const CLOSEOUT_NOTE = "farelookup-closeout-v1";

export type Totals = { count: number; miles: number | null; minutes: number | null };
type Note = { reference: Totals | null; snapshot: string; previousNotes?: string | null };

const sumOrNull = (values: (number | null)[]) => (values.some(value => value == null) ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0));
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The day's jobs that count for the review: scheduled or completed. */
const dayJobs = (date: string, ledger: Ledger) => ledger.jobs.filter(job => job.business_date === date && (job.status === "completed" || job.status === "scheduled"));

/** The drives the day recorded, from Aximote or entered by hand: what's compared with Aximote's own totals. */
export function recordedTotals(date: string, drives: readonly DriveRow[]): Totals {
  const rows = drives.filter(drive => isCarTrip(drive) && drive.business_date === date);
  return { count: rows.length, miles: sumOrNull(rows.map(row => row.distance_mi)), minutes: sumOrNull(rows.map(row => row.duration_minutes)) };
}

export function aximoteTotals(trips: readonly { distance_mi: number | null; duration_minutes: number | null }[]): Totals {
  return { count: trips.length, miles: sumOrNull(trips.map(trip => trip.distance_mi)), minutes: sumOrNull(trips.map(trip => trip.duration_minutes)) };
}

const TOLERANCE = { count: 0, miles: 0.1, minutes: 1 } as const;
export type Metric = keyof typeof TOLERANCE;
export type Comparison = { key: Metric; recorded: number | null; expected: number | null; difference: number | null; matches: boolean };

/**
 * Trips must match exactly; miles to a tenth; minutes to one, as before. A total Aximote's side leaves blank
 * isn't compared, as the old review allowed; a saved total that's incomplete never matches one that's given.
 */
export function compareTotals(recorded: Totals, expected: Totals): Comparison[] {
  return (Object.keys(TOLERANCE) as Metric[]).map(key => {
    const a = recorded[key];
    const b = expected[key];
    const difference = a == null || b == null ? null : round3(b - a);
    return { key, recorded: a, expected: b, difference, matches: b == null || (difference != null && Math.abs(difference) <= TOLERANCE[key]) };
  });
}

/** What still needs the driver before the day can close. */
export function toCheck(date: string, ledger: Ledger): { jobs: JobRow[]; drives: DriveRow[] } {
  const jobs = dayJobs(date, ledger).filter(job => job.status === "scheduled" || job.fare == null || job.working_minutes == null || job.review_state !== "confirmed");
  const drives = ledger.drives.filter(drive => isCarTrip(drive) && drive.business_date === date && driveNeedsMatch(drive, ledger.jobs));
  return { jobs, drives };
}

/** The day's driving as it stands: jobs, and the drives on the day or linked to its jobs. Money is left out, as before. */
export function snapshot(date: string, ledger: Ledger): string {
  const jobs = dayJobs(date, ledger);
  const linked = new Set(jobs.flatMap(job => jobDrives(job, ledger.drives).map(drive => drive.id)));
  const drives = ledger.drives.filter(drive => drive.business_date === date || linked.has(drive.id));
  return JSON.stringify({
    jobs: jobs.map(job => [job.id, job.status, job.fare, job.working_minutes, job.review_state]).sort(),
    drives: drives.map(d => [d.id, d.job_id, d.business_date, d.source, d.category, d.distance_mi, d.duration_minutes, d.started_at]).sort(),
  });
}

export function readNote(notes: string | null): Note | null {
  if (!notes?.startsWith(CLOSEOUT_NOTE + "\n")) return null;
  try {
    return JSON.parse(notes.slice(CLOSEOUT_NOTE.length + 1)) as Note;
  } catch {
    return null;
  }
}

export type CloseoutState = { state: "open" } | { state: "closed"; at: string; reference: Totals | null } | { state: "changed"; at: string };

export function closeoutState(date: string, ledger: Ledger): CloseoutState {
  const row = ledger.reconciliations.find(entry => entry.business_date === date);
  if (row?.state !== "reviewed" || !row.reviewed_at) return { state: "open" };
  const note = readNote(row.notes);
  return note?.snapshot === snapshot(date, ledger) ? { state: "closed", at: row.reviewed_at, reference: note.reference } : { state: "changed", at: row.reviewed_at };
}

/** The row that closes the day. Notes that weren't the app's own are kept. */
export function closeoutRow(userId: string, date: string, ledger: Ledger, reference: Totals, now = new Date()) {
  const previous: ReconciliationRow | undefined = ledger.reconciliations.find(entry => entry.business_date === date);
  const previousNotes = previous?.notes && !readNote(previous.notes) ? previous.notes : (readNote(previous?.notes ?? null)?.previousNotes ?? null);
  const note: Note = { reference, snapshot: snapshot(date, ledger), ...(previousNotes ? { previousNotes } : {}) };
  return { user_id: userId, business_date: date, state: "reviewed", reviewed_at: now.toISOString(), notes: CLOSEOUT_NOTE + "\n" + JSON.stringify(note) };
}
