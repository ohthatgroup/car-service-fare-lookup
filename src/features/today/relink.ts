import type { Actuals, DriveRow, JobRow } from "../ledger";
import { jobDrives } from "./totals";

/**
 * A job's actuals after one drive moves in or out of it. Driving time is re-summed from its drives when they
 * timed only the driving (as the old app's Add actuals did), otherwise it stays. Null when nothing changes or
 * the job has no fare, which the server's actuals call needs.
 */
export function relinkActuals(job: JobRow, drives: readonly DriveRow[], driveId: string, add: boolean): Actuals | null {
  if (job.fare == null) return null;
  const current = jobDrives(job, drives).map(drive => drive.id);
  const ids = add ? [...new Set([...current, driveId])] : current.filter(id => id !== driveId);
  if (ids.length === current.length && ids.every(id => current.includes(id))) return null;
  const picked = drives.filter(drive => ids.includes(drive.id));
  const waiting = job.waiting_minutes ?? 0;
  // The drives' own minutes, added up, are the driving time whenever every drive has them (the owner's rule, Dec 8).
  const timed = picked.length > 0 && picked.every(drive => drive.duration_minutes != null);
  const driving = timed
    ? picked.reduce((total, drive) => total + (drive.duration_minutes ?? 0), 0)
    : (job.driving_minutes ?? Math.max(0, (job.working_minutes ?? 0) - waiting));
  return { fare: job.fare, driving, waiting, driveIds: ids, paid: false };
}
