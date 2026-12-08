import { workDay, type DriveRow, type JobRow, type Ledger } from "../ledger";
import { dateOffset, jobDrives } from "./totals";

/** When a ride started: its own start time, else its first drive's; null when neither is known. */
export function jobStart(job: JobRow, drives: readonly DriveRow[]): string | null {
  if (job.started_at) return job.started_at;
  const starts = jobDrives(job, drives).map(drive => drive.started_at).filter((at): at is string => !!at).sort();
  return starts[0] ?? null;
}

/** When a ride ended: its last drive's end; null when it has no timed drive. */
export function jobEnd(job: JobRow, drives: readonly DriveRow[]): string | null {
  const ends = jobDrives(job, drives).map(drive => drive.ended_at).filter((at): at is string => !!at).sort();
  return ends.at(-1) ?? null;
}

/** From this hour, New York time, to the start of the next work day, a drive or a ride is overnight work. */
export const NIGHT_STARTS_AT = 20;
/** Overnight drives saved before the 4 AM work day began may still sit on their calendar day, so the night reaches to here. */
const NIGHT_ENDS_AT = 6;

const nyHour = (at: string) =>
  Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(at)));

/** Whether a drive is overnight, when a ride logged on the day before or the day after is as likely as the drive's own day's. */
export function overnight(at: string | null): boolean {
  if (!at) return false;
  const hour = nyHour(at);
  return hour >= NIGHT_STARTS_AT || hour < NIGHT_ENDS_AT;
}

/** The days whose rides an overnight drive may belong to: its own, the day before and the day after. */
export function nightDays(at: string | null, day: string): string[] {
  return overnight(at) ? [day, dateOffset(day, -1), dateOffset(day, 1)] : [day];
}

/** A place by its own name, before the street or town after a comma: "Beth Medrash, 152 Rodney Street" is "Beth Medrash". */
export const shortPlace = (place: string | null | undefined) => (place ?? "").split(",")[0]?.trim() ?? "";

/** A ride by its places' own names, "Beth Medrash → Newark Liberty Airport", for rows that list many rides. */
export const shortRoute = (job: { pickup: string | null; destination: string | null }) =>
  [shortPlace(job.pickup), shortPlace(job.destination)].filter(Boolean).join(" → ") || "Job";

export type JobChoice = { job: JobRow; at: string | null };

const gap = (a: string | null, b: string | null) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) : Infinity);

/**
 * The rides a drive most likely belongs to: those of its own day and, for an overnight drive, the day before's and the
 * day after's too (a ride that ran past midnight, or the drive home after it). The ride whose start or end is nearest
 * the drive comes first, then those with no time, the work day the drive falls in first. The ride already picked stays
 * on the list, first, wherever it's from.
 */
export function dayChoices(ledger: Ledger, day: string, at: string | null, picked: string | null): JobChoice[] {
  const days = nightDays(at, day);
  // Among rides with no time, the drive's own work day first (the night before's, for a drive saved on its calendar day).
  const own = at ? workDay(new Date(at)) : day;
  const rank = (job: JobRow) => (job.business_date === own ? 0 : job.business_date === day ? 1 : 2);
  const choices = ledger.jobs
    .filter(job => job.status === "completed" && (days.includes(job.business_date) || job.id === picked))
    .map(job => ({ job, at: jobStart(job, ledger.drives), near: Math.min(gap(jobStart(job, ledger.drives), at), gap(jobEnd(job, ledger.drives), at)) }));
  return choices.sort((a, b) =>
    (b.job.id === picked ? 1 : 0) - (a.job.id === picked ? 1 : 0) ||
    (days.includes(a.job.business_date) ? 0 : 1) - (days.includes(b.job.business_date) ? 0 : 1) ||
    a.near - b.near ||
    (a.at ? 0 : 1) - (b.at ? 0 : 1) || rank(a.job) - rank(b.job) || (a.at ?? "").localeCompare(b.at ?? ""))
    .map(({ job, at: start }) => ({ job, at: start }));
}

/** The ways a day gets typed: "2026-11-24", "tuesday", "tue", "november 24", "nov 24", "11/24", "11/24/2026". */
function dateForms(date: string): string[] {
  const on = new Date(date + "T12:00:00Z");
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(on).toLowerCase();
  const [year = "", month = "", dayOf = ""] = date.split("-");
  const md = Number(month) + "/" + Number(dayOf);
  return [date, part({ weekday: "long" }), part({ weekday: "short" }), part({ month: "long", day: "numeric" }), part({ month: "short", day: "numeric" }), md, md + "/" + year];
}

/**
 * Any ride, found by place or customer, every word typed in any case ("williamsburg", "monsey stern"), or by its
 * day as it's usually typed ("nov 24", "11/24", "tuesday"). Rides nearest the drive's day come first.
 */
export function searchChoices(ledger: Ledger, query: string, day: string, limit = 20): JobChoice[] {
  const typed = query.toLowerCase().trim().replace(/\s+/g, " ");
  if (!typed) return [];
  const terms = typed.split(" ");
  const from = Date.parse(day + "T12:00:00Z");
  return ledger.jobs
    .filter(job => job.status === "completed")
    .filter(job => {
      if (dateForms(job.business_date).some(form => form.startsWith(typed))) return true;
      const text = [job.pickup, job.destination, job.customer].filter(Boolean).join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    })
    .map(job => ({ job, at: jobStart(job, ledger.drives) }))
    .sort((a, b) =>
      Math.abs(Date.parse(a.job.business_date + "T12:00:00Z") - from) - Math.abs(Date.parse(b.job.business_date + "T12:00:00Z") - from) ||
      (b.at ?? "").localeCompare(a.at ?? ""))
    .slice(0, limit);
}
