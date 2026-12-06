import type { DriveRow, JobRow, Ledger } from "../ledger";
import { jobDrives } from "./totals";

/** When a ride started: its own start time, else its first drive's; null when neither is known. */
export function jobStart(job: JobRow, drives: readonly DriveRow[]): string | null {
  if (job.started_at) return job.started_at;
  const starts = jobDrives(job, drives).map(drive => drive.started_at).filter((at): at is string => !!at).sort();
  return starts[0] ?? null;
}

/** A place by its own name, before the street or town after a comma: "Beth Medrash, 152 Rodney Street" is "Beth Medrash". */
export const shortPlace = (place: string | null | undefined) => (place ?? "").split(",")[0]?.trim() ?? "";

/** A ride by its places' own names, "Beth Medrash → Newark Liberty Airport", for rows that list many rides. */
export const shortRoute = (job: { pickup: string | null; destination: string | null }) =>
  [shortPlace(job.pickup), shortPlace(job.destination)].filter(Boolean).join(" → ") || "Job";

export type JobChoice = { job: JobRow; at: string | null };

const gap = (a: string | null, b: string | null) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) : Infinity);

/**
 * The rides a drive most likely belongs to: those of its own day, the one that started nearest the drive first,
 * then those with no time. The ride already picked stays on the list, first, wherever it's from.
 */
export function dayChoices(ledger: Ledger, day: string, at: string | null, picked: string | null): JobChoice[] {
  const choices = ledger.jobs
    .filter(job => job.status === "completed" && (job.business_date === day || job.id === picked))
    .map(job => ({ job, at: jobStart(job, ledger.drives) }));
  return choices.sort((a, b) =>
    (b.job.id === picked ? 1 : 0) - (a.job.id === picked ? 1 : 0) ||
    (a.job.business_date === day ? 0 : 1) - (b.job.business_date === day ? 0 : 1) ||
    gap(a.at, at) - gap(b.at, at) ||
    (a.at ? 0 : 1) - (b.at ? 0 : 1) || (a.at ?? "").localeCompare(b.at ?? ""));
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
