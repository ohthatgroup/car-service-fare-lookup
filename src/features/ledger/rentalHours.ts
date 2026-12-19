import { rentalOn } from "./dates";
import type { DriveRow, JobRow, Ledger } from "./types";

export const isCarTrip = (drive: DriveRow) => drive.source === "aximote" || drive.source === "manual_car_trip";
/** Aximote API trips time the whole stop, not only the drive. */
export const hasElapsedTime = (drive: DriveRow) => drive.source === "aximote" && !!drive.source_key?.startsWith("api:");

/** The drives a job used: by drive_ids on newer jobs, by the drive's job_id on older ones. */
export function jobDrives(job: JobRow, drives: readonly DriveRow[]): DriveRow[] {
  return drives.filter(drive => isCarTrip(drive) && drive.category !== "personal"
    && (job.drive_ids ? job.drive_ids.includes(drive.id) : drive.job_id === job.id));
}

/** Working minutes per job, without counting a drive twice when two jobs share it. */
export function workMinutes(jobs: readonly JobRow[], drives: readonly DriveRow[]) {
  const seen = new Set<string>();
  return jobs.map(job => {
    const shared = jobDrives(job, drives).reduce((minutes, drive) => {
      const repeat = seen.has(drive.id);
      seen.add(drive.id);
      return minutes + (repeat && !hasElapsedTime(drive) ? (drive.duration_minutes ?? 0) : 0);
    }, 0);
    return { job, minutes: (job.working_minutes ?? 0) - shared };
  });
}

/**
 * Each rental with the hours worked in it so far, counted day by day as Today counts them. Once they pass the planned
 * hours, the car's hourly cost becomes its price over the hours worked, so the whole rental never charges more than it cost.
 */
export function withRentalHours(ledger: Ledger): Ledger {
  if (!ledger.rentals.length) return ledger;
  const minutes = new Map<string, number>();
  const byDate = new Map<string, JobRow[]>();
  for (const job of ledger.jobs) {
    if (job.status !== "completed") continue;
    byDate.set(job.business_date, [...(byDate.get(job.business_date) ?? []), job]);
  }
  for (const [date, jobs] of byDate) {
    const rental = rentalOn(ledger.rentals, date);
    if (!rental) continue;
    const day = workMinutes(jobs, ledger.drives).reduce((total, entry) => total + entry.minutes, 0);
    minutes.set(rental.id, (minutes.get(rental.id) ?? 0) + day);
  }
  return { ...ledger, rentals: ledger.rentals.map(rental => ({ ...rental, worked_hours: (minutes.get(rental.id) ?? 0) / 60 })) };
}
