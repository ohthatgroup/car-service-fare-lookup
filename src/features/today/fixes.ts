import { money } from "../../lib/money";
import type { JobRow } from "../ledger";
import type { Layer } from "./layers";
import type { DayTotals, Missing } from "./totals";

/** One reason take-home is an estimate, and the sheet that fixes it. */
export type Flag = { key: Missing; label: string; fix: Layer | null };

type Scope = {
  missing: readonly Missing[];
  /** The days in view, each with its own totals. */
  days: readonly DayTotals[];
  /** The completed jobs in view. */
  jobs: readonly JobRow[];
  /** Jobs at a work week's edge whose start time isn't known. */
  uncertainIds?: ReadonlySet<string>;
};

const round = (n: number) => Math.round(n * 100) / 100;

function jobsFix(title: string, jobs: readonly JobRow[]): Layer | null {
  const [first] = jobs;
  if (!first) return null;
  return jobs.length === 1 ? { kind: "job", id: first.id } : { kind: "jobs", title, ids: jobs.map(job => job.id) };
}

function daysFix(title: string, open: "fuel" | "drives", days: { date: string; detail: string }[]): Layer | null {
  const [first] = days;
  if (!first) return null;
  if (days.length === 1) return open === "fuel" ? { kind: "dayCost", cost: "fuel", date: first.date } : { kind: "drives", date: first.date };
  return { kind: "days", title, open, days };
}

/**
 * Each reason take-home is an estimate leads to where it's fixed: a job missing its fare or time opens the job (or
 * the list of them), estimated gas opens the day's gas (or the days), and no rental period opens a new one.
 * Drives to match aren't a flag: they have their own row (see matchFix).
 */
export function flagsFor({ missing, days, jobs, uncertainIds }: Scope): Flag[] {
  const flags: Flag[] = [];
  for (const key of missing) {
    switch (key) {
      case "fares":
        flags.push({ key, label: "Fare missing", fix: jobsFix("Fare missing", jobs.filter(job => job.fare == null)) });
        break;
      case "hours":
        flags.push({ key, label: "Working time missing", fix: jobsFix("Working time missing", jobs.filter(job => job.working_minutes == null)) });
        break;
      case "times":
        flags.push({ key, label: "Start time missing", fix: jobsFix("Start time missing", jobs.filter(job => uncertainIds?.has(job.id))) });
        break;
      case "rental":
        flags.push({ key, label: "No rental period", fix: { kind: "rental" } });
        break;
      case "fuel": {
        const estimated = days.filter(day => day.missing.includes("fuel")).sort((a, b) => b.date.localeCompare(a.date));
        const fromAximote = estimated.some(day => day.drives.length > 0);
        const label = fromAximote ? "Gas estimated" : "No gas";
        flags.push({ key, label, fix: daysFix(label, "fuel", estimated.map(day => ({ date: day.date, detail: money(round(day.fuelCost)) }))) });
        break;
      }
      case "drives":
        break;
    }
  }
  return flags;
}

/** Drives still to match in view: how many, and where matching starts (the day, or a list of days). */
export function matchFix(days: readonly DayTotals[]): { count: number; fix: Layer | null } {
  const waiting = days.filter(day => day.unmatched.length > 0).sort((a, b) => b.date.localeCompare(a.date));
  return {
    count: waiting.reduce((n, day) => n + day.unmatched.length, 0),
    fix: daysFix("Match drives", "drives", waiting.map(day => ({ date: day.date, detail: String(day.unmatched.length) }))),
  };
}
