import { round2 } from "../pricing";
import { DAY_STARTS_AT, type DriveRow, type JobRow } from "../ledger";

/** A drive as Aximote reports it, through /api/aximote. */
export type AximoteTrip = {
  source_key: string;
  trip_id?: string | null;
  started_at: string;
  ended_at: string | null;
  distance_mi: number | null;
  duration_minutes: number | null;
  fuel_gallons: number | null;
  origin: string | null;
  destination: string | null;
};

export type DriveKind = "pickup" | "passenger" | "waiting" | "empty_return" | "business_other" | "personal";
export const DRIVE_KINDS: Record<DriveKind, string> = {
  pickup: "Drive to pickup",
  passenger: "With passenger",
  waiting: "Waiting",
  empty_return: "Drive back empty",
  business_other: "Other work driving",
  personal: "Personal",
};

export type Proposal = { trip: AximoteTrip; recorded: boolean; jobId: string | null; kind: DriveKind | null };

/** A trip already in the ledger: same key, or a drive that started within a minute of it. */
export function isRecorded(trip: AximoteTrip, drives: readonly DriveRow[]): boolean {
  const start = Date.parse(trip.started_at);
  return drives.some(old => old.source_key === trip.source_key || (!!old.started_at && Math.abs(Date.parse(old.started_at) - start) < 60_000));
}

/**
 * Matches a day's drives to its jobs. Jobs are logged when they're done, so the drives that ended before a
 * job was logged (and after the one before it) belong to it: its longest drive carried the passenger, the
 * ones before it were the drive to the pickup, and anything after it the passenger too (more stops).
 * Drives after the last job wait for the driver to say what they were.
 */
export function matchDrives(trips: readonly AximoteTrip[], jobs: readonly JobRow[], drives: readonly DriveRow[], ownPlace: (trip: AximoteTrip) => boolean = () => false): Proposal[] {
  const sorted = [...trips].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  const logged = jobs
    .filter(job => job.status === "completed" && job.created_at)
    .sort((a, b) => Date.parse(a.created_at ?? "") - Date.parse(b.created_at ?? ""));
  const groups = new Map<string, AximoteTrip[]>();
  const proposals = new Map<AximoteTrip, Proposal>();
  for (const trip of sorted) {
    const recorded = isRecorded(trip, drives);
    const end = Date.parse(trip.ended_at ?? trip.started_at);
    // Two minutes of grace: a job is often logged while the drive is still closing out.
    const job = recorded ? undefined : logged.find(row => end <= Date.parse(row.created_at ?? "") + 120_000);
    proposals.set(trip, { trip, recorded, jobId: job?.id ?? null, kind: null });
    if (job) groups.set(job.id, [...(groups.get(job.id) ?? []), trip]);
  }
  for (const group of groups.values()) {
    // A drive to or from the driver's own place never carried the passenger, however long.
    const riders = group.filter(trip => !ownPlace(trip));
    const longest = (riders.length ? riders : group).reduce((best, trip) => ((trip.distance_mi ?? 0) > (best.distance_mi ?? 0) ? trip : best));
    const at = group.indexOf(longest);
    group.forEach((trip, index) => {
      const proposal = proposals.get(trip);
      if (proposal) proposal.kind = index < at ? "pickup" : "passenger";
    });
  }
  return sorted.map(trip => proposals.get(trip) as Proposal);
}

/** Aximote reports gallons; the fuel cost is those gallons at the driver's gas price. */
export function tripFuelCost(trip: AximoteTrip, gasPrice: number | null | undefined): number | null {
  return trip.fuel_gallons != null && gasPrice ? round2(trip.fuel_gallons * gasPrice) : null;
}

/** How far New York's wall clock is behind UTC at an instant, in milliseconds. */
function newYorkOffset(instant: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(instant));
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const wall = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return instant - wall;
}

/** The UTC instant of a New York wall-clock time ("14:05") on a day, right across daylight saving changes. */
export function newYorkInstant(date: string, hhmm = "00:00"): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const naive = Date.parse(date + "T00:00:00Z") + (h * 60 + m) * 60_000;
  const guess = naive + newYorkOffset(naive + 5 * 3_600_000);
  return new Date(naive + newYorkOffset(guess)).toISOString();
}

/** The UTC instant of New York midnight at the start of a day, right across daylight saving changes. */
export const newYorkMidnight = (date: string): string => newYorkInstant(date);

/** A work day, as the proxy takes it: from 4 AM New York time that day to 4 AM the next, so the small hours go with the night before. */
export function workDayRange(date: string): { since: string; until: string } {
  const next = new Date(date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  const at = String(DAY_STARTS_AT).padStart(2, "0") + ":00";
  return { since: newYorkInstant(date, at), until: newYorkInstant(next.toISOString().slice(0, 10), at) };
}

/** New York midnight to midnight for a day. */
export function nyDayRange(date: string): { since: string; until: string } {
  const next = new Date(date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  return { since: newYorkMidnight(date), until: newYorkMidnight(next.toISOString().slice(0, 10)) };
}
