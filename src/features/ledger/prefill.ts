import { round2, round3 } from "../pricing";
import type { DriveRow, JobRow } from "./types";

export type RateInputs = { miles: number; hours: number; returnMiles: number; returnHours: number };

const isCarTrip = (drive: DriveRow) => drive.source === "aximote" || drive.source === "manual_car_trip";
/** Aximote's own API trips time the whole stop, not the drive, so their minutes can't stand for a return leg. */
const hasElapsedTime = (drive: DriveRow) => drive.source === "aximote" && !!drive.source_key?.startsWith("api:");
const sum = (rows: DriveRow[], key: "distance_mi" | "duration_minutes") => rows.reduce((total, row) => total + (row[key] ?? 0), 0);

/**
 * Miles and time for a route, from the last confirmed job on it and the drives matched to that job
 * (the same rule the old calculator used). The empty drive home is split out unless the trip ends in an
 * operating zone. Null when there is no such job, or its drives don't add up.
 */
export function prefillFromJobs(
  route: { from: string; to: string },
  jobs: readonly JobRow[],
  drives: readonly DriveRow[],
  keyOf: (name: string | null) => string,
  endsAtHub: boolean,
): (RateInputs & { jobDate: string }) | null {
  const from = keyOf(route.from);
  const to = keyOf(route.to);
  if (!from || !to) return null;
  const job = jobs
    .filter(row => row.status === "completed" && row.review_state === "confirmed" && (row.working_minutes ?? 0) > 0
      && keyOf(row.pickup) === from && keyOf(row.destination) === to)
    .sort((a, b) => b.business_date.localeCompare(a.business_date))[0];
  if (!job) return null;
  const linked = new Set(job.drive_ids ?? []);
  const legs = drives.filter(row => (row.job_id === job.id || linked.has(row.id)) && isCarTrip(row)
    && !["personal", "unclassified", "waiting"].includes(row.category));
  if (!legs.length || legs.some(row => row.distance_mi == null)) return null;
  const returnLegs = endsAtHub ? [] : legs.filter(row => row.category === "empty_return");
  if (returnLegs.some(row => row.duration_minutes == null || hasElapsedTime(row))) return null;
  const returnMinutes = sum(returnLegs, "duration_minutes");
  const miles = round3(sum(legs, "distance_mi") - sum(returnLegs, "distance_mi"));
  const working = job.working_minutes ?? 0;
  if (miles <= 0 || working <= returnMinutes) return null;
  return {
    miles,
    hours: round2((working - returnMinutes) / 60),
    returnMiles: round3(sum(returnLegs, "distance_mi")),
    returnHours: round2(returnMinutes / 60),
    jobDate: job.business_date,
  };
}
