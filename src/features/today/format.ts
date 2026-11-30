import { hoursLabel } from "../../lib/time";
import type { DriveRow } from "../ledger";
import type { Missing } from "./totals";

export { hoursLabel };

/** "Fri, Nov 28" for a YYYY-MM-DD day. */
export function dayLabel(date: string, options: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
}

/** "Nov 22 – 28" or "Nov 29 – Dec 5". */
export function rangeLabel(start: string, end: string): string {
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return dayLabel(start, { month: "short", day: "numeric" }) + " – " + (sameMonth ? dayLabel(end, { day: "numeric" }) : dayLabel(end, { month: "short", day: "numeric" }));
}

/** Why take-home is an estimate, in a few words each. */
export function missingLabel(missing: readonly Missing[], unmatched: number, fuelFromAximote: boolean): string | null {
  const words = missing.map(part => {
    switch (part) {
      case "fares": return "Fare missing";
      case "hours": return "Working time missing";
      case "rental": return "No rental period";
      case "fuel": return fuelFromAximote ? "Gas estimated" : "No gas";
      case "drives": return unmatched === 1 ? "1 drive to match" : unmatched + " drives to match";
      case "times": return "Start time missing";
    }
  });
  return words.length ? words.join(" · ") : null;
}

const clockTime = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

/** "2h 15m", "45m": hours worked where space is tight, as Screen Time writes them. */
export function shortHours(hours: number): string {
  const minutes = Math.round(hours * 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? h + "h " + m + "m" : h + "h") : m + "m";
}

/** "8:05 AM" in New York for an instant. */
export const clockLabel = (at: string) => clockTime.format(new Date(at));

/** "8:05 AM · Borough Park → JFK": when a drive started and where it went. */
export const driveTitle = (drive: Pick<DriveRow, "origin" | "destination" | "started_at">) =>
  [drive.started_at ? clockTime.format(new Date(drive.started_at)) : null, [drive.origin, drive.destination].filter(Boolean).join(" → ") || null].filter(Boolean).join(" · ") || "Drive";

/** "18.4 mi · 45 min". */
export const driveFacts = (drive: Pick<DriveRow, "distance_mi" | "duration_minutes">) =>
  [drive.distance_mi != null ? Math.round(drive.distance_mi * 10) / 10 + " mi" : null, drive.duration_minutes != null ? hoursLabel(drive.duration_minutes / 60) : null].filter(Boolean).join(" · ");
