import { supabase } from "../../lib/supabase";
import { todayNY, type DriveRow, type JobRow, type Ledger } from "../ledger";
import { fetchTrips } from "./aximote";
import { isRecorded, matchDrives, tripFuelCost, type AximoteTrip, type DriveKind } from "./drives";
import { driveNeedsMatch, isCarTrip } from "./totals";

/** How far back a sync looks when the last saved drive is older; older days fill in when their Drives sheet opens. */
export const SYNC_DAYS = 14;

/** The days to look at: from the day of the newest saved Aximote drive through today, at most SYNC_DAYS of them, and always today. */
export function syncDates(drives: readonly DriveRow[], today: string): string[] {
  const latest = drives
    .filter(drive => drive.source === "aximote" && drive.started_at)
    .reduce<string | null>((best, drive) => (!best || (drive.started_at ?? "") > best ? drive.started_at : best), null);
  const floor = shiftDay(today, -(SYNC_DAYS - 1));
  const from = latest ? todayNY(new Date(latest)) : today;
  const dates: string[] = [];
  const start = from < floor ? floor : from > today ? today : from;
  for (let date = start; date <= today; date = shiftDay(date, 1)) dates.push(date);
  return dates;
}

function shiftDay(date: string, days: number): string {
  const day = new Date(date + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** Finished drives that aren't in the ledger yet, once each. A drive still going has no end and waits for the next sync. */
export function newTrips(trips: readonly AximoteTrip[], drives: readonly DriveRow[]): AximoteTrip[] {
  const seen = new Set<string>();
  return trips.filter(trip => {
    if (!trip.ended_at || seen.has(trip.source_key) || isRecorded(trip, drives)) return false;
    seen.add(trip.source_key);
    return true;
  });
}

/** A drive as saved before the driver says what it was: no job, unclassified. */
export function unclassifiedRow(trip: AximoteTrip, date: string, userId: string, gasPrice: number | null | undefined) {
  return {
    user_id: userId, business_date: date, source: "aximote", source_key: trip.source_key, started_at: trip.started_at, ended_at: trip.ended_at,
    distance_mi: trip.distance_mi, duration_minutes: trip.duration_minutes, origin: trip.origin, destination: trip.destination,
    category: "unclassified", job_id: null, fuel_gallons: trip.fuel_gallons, reported_fuel_cost: tripFuelCost(trip, gasPrice),
    fuel_rate_gal_per_100_mi: trip.fuel_gallons != null && trip.distance_mi ? Math.round((trip.fuel_gallons / trip.distance_mi) * 100 * 10_000) / 10_000 : null,
  };
}

/** Saves a day's new drives as unclassified. The database's unique key on each drive keeps a second save from doubling it. */
export async function saveTrips(trips: readonly AximoteTrip[], date: string, ledger: Ledger, userId: string): Promise<number> {
  // Only drives that started that New York day, the day each is saved under.
  const sameDay = trips.filter(trip => todayNY(new Date(trip.started_at)) === date);
  const rows = newTrips(sameDay, ledger.drives).map(trip => unclassifiedRow(trip, date, userId, ledger.settings.gasPrice));
  if (!rows.length) return 0;
  const { data, error } = await supabase.from("fl2_segments")
    .upsert(rows, { onConflict: "user_id,source,source_key", ignoreDuplicates: true }).select("id");
  if (error) throw new Error(error.message);
  return data.length;
}

/** Fetches every day since the newest saved drive and saves what's new. Returns how many drives were added. */
export async function syncDrives(ledger: Ledger, userId: string, today = todayNY()): Promise<number> {
  let added = 0;
  for (const date of syncDates(ledger.drives, today)) added += await saveTrips(await fetchTrips(date), date, ledger, userId);
  return added;
}

export type Choice = { jobId: string | null; kind: DriveKind | null };

/** A saved drive in the shape matching reads. */
function asTrip(drive: DriveRow): AximoteTrip {
  return {
    source_key: drive.id, started_at: drive.started_at ?? "", ended_at: drive.ended_at, distance_mi: drive.distance_mi,
    duration_minutes: drive.duration_minutes, fuel_gallons: drive.fuel_gallons ?? null, origin: drive.origin, destination: drive.destination,
  };
}

/**
 * A day's drives still to match, each with a suggested job and kind: the job it ended before for an unclassified drive,
 * as a new drive is matched, and the kind it already has otherwise.
 */
export function toMatch(date: string, ledger: Ledger): { drive: DriveRow; suggested: Choice }[] {
  const drives = ledger.drives
    .filter(drive => isCarTrip(drive) && drive.business_date === date && driveNeedsMatch(drive, ledger.jobs))
    // A drive added by hand with no start time still needs matching; it goes last, with no suggestion from the clock.
    .sort((a, b) => (a.started_at ? 0 : 1) - (b.started_at ? 0 : 1) || (a.started_at ?? "").localeCompare(b.started_at ?? ""));
  const ids = new Set(drives.map(drive => drive.id));
  const jobs: JobRow[] = ledger.jobs.filter(job => job.business_date === date && job.status === "completed");
  const unclassified = drives.filter(drive => drive.category === "unclassified" && drive.started_at);
  const proposals = matchDrives(unclassified.map(asTrip), jobs, ledger.drives.filter(drive => !ids.has(drive.id)));
  return drives.map(drive => {
    const proposal = proposals.find(p => p.trip.source_key === drive.id);
    const suggested: Choice = proposal
      ? { jobId: proposal.jobId, kind: proposal.kind }
      : { jobId: drive.job_id, kind: drive.category === "unclassified" ? null : (drive.category as DriveKind) };
    return { drive, suggested };
  });
}

/** Whether a choice says enough to save: personal, or a job and a kind. */
export const choiceComplete = (choice: Choice) => choice.kind === "personal" || (!!choice.jobId && !!choice.kind);
