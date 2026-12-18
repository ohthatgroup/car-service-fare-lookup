import { dayStartsAt, edits, nightStartsAt, workDay, type DriveRow, type JobRow, type Ledger } from "../ledger";
import type { Choice } from "./sync";
import { driveNeedsMatch, isCarTrip, jobDrives } from "./totals";

/** One place in the day: a job with the drives that belong to it, or a drive on no job. */
export type TimelineItem =
  | { kind: "job"; key: string; at: string | null; job: JobRow; drives: DriveRow[] }
  | { kind: "drive"; key: string; at: string | null; drive: DriveRow; toMatch: boolean };

const byStart = (a: { started_at: string | null }, b: { started_at: string | null }) =>
  (a.started_at ? 0 : 1) - (b.started_at ? 0 : 1) || (a.started_at ?? "").localeCompare(b.started_at ?? "");

/**
 * The day in the order it happened. A job sits at the time it started, or its first drive's, or when it was logged;
 * its drives fold under it. Drives on no job sit at their own time, those still to match marked. Anything without a
 * time goes last.
 */
export function dayTimeline(date: string, ledger: Ledger): TimelineItem[] {
  const jobs = ledger.jobs.filter(job => job.business_date === date && job.status === "completed");
  const onJob = new Set<string>();
  const items: TimelineItem[] = jobs.map(job => {
    const drives = jobDrives(job, ledger.drives).sort(byStart);
    for (const drive of drives) onJob.add(drive.id);
    const at = job.started_at ?? drives.find(drive => drive.started_at)?.started_at ?? job.created_at ?? null;
    return { kind: "job", key: job.id, at, job, drives };
  });
  for (const drive of ledger.drives) {
    if (!isCarTrip(drive) || drive.business_date !== date || onJob.has(drive.id)) continue;
    items.push({ kind: "drive", key: drive.id, at: drive.started_at, drive, toMatch: driveNeedsMatch(drive, ledger.jobs) });
  }
  return items.sort((a, b) => (a.at ? 0 : 1) - (b.at ? 0 : 1) || (a.at ?? "").localeCompare(b.at ?? ""));
}

/**
 * Saves drives as matched: each gets its kind and job, and each job with newly matched drives takes its drives
 * as its working time (plus any waiting already recorded).
 */
export async function saveMatches(matched: readonly { drive: DriveRow; choice: Choice }[], date: string, ledger: Ledger, userId: string) {
  for (const { drive, choice } of matched) {
    await edits.updateDrive(drive.id, userId, { category: choice.kind ?? "unclassified", job_id: choice.kind === "personal" ? null : choice.jobId });
  }
  // Each job a drive joined, a ride from another day as much as one of this day.
  const jobs = ledger.jobs.filter(job => job.status === "completed" && matched.some(entry => entry.choice.kind !== "personal" && entry.choice.jobId === job.id));
  for (const job of jobs) {
    const added = matched.filter(entry => entry.choice.kind !== "personal" && entry.choice.jobId === job.id).map(entry => entry.drive);
    if (!added.length || job.fare == null) continue;
    const existing = jobDrives(job, ledger.drives).filter(drive => !added.some(other => other.id === drive.id));
    const driving = [...existing, ...added].reduce((total, drive) => total + (drive.duration_minutes ?? 0), 0);
    await edits.saveActuals(job, { fare: job.fare, driving, waiting: job.waiting_minutes ?? 0, driveIds: [...existing, ...added].map(drive => drive.id), paid: false }, ledger.rentals, date);
  }
}

/** From the driver's night hour (8 PM unless set), New York time, a day with no job still scheduled counts as over. */

/**
 * Whether the day's work is done, so matching its last drive leads on to closing it: an earlier day, or
 * today from the night hour with no job still scheduled.
 */
export function dayIsOver(date: string, ledger: Ledger, now = new Date()): boolean {
  const today = workDay(now);
  if (date !== today) return date < today;
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(now));
  return (hour >= nightStartsAt() || hour < dayStartsAt()) && !ledger.jobs.some(job => job.business_date === date && job.status === "scheduled");
}
