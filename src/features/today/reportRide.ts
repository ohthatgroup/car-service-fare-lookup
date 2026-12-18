import { clockLabel, hoursLabel } from "./format";
import type { Shows } from "./reportShows";

type Ride = { minutes: number | null; start: string | null; end: string | null; waiting: number | null; methods: readonly string[] };

/** "9:15 AM – 10:40 AM", or the start alone, or null. */
export function rideTimes(ride: Pick<Ride, "start" | "end">): string | null {
  if (!ride.start) return null;
  return clockLabel(ride.start) + (ride.end ? " – " + clockLabel(ride.end) : "");
}

/**
 * What a report's line under a ride says, as Shows allows: its times, working time and wait, then how it was paid.
 * Without times it says nothing of them, not even that working time is missing.
 */
export function rideFacts(ride: Ride, shows: Shows): string[] {
  const parts: (string | null)[] = [];
  if (shows.times) {
    parts.push(rideTimes(ride));
    parts.push(ride.minutes != null ? hoursLabel(ride.minutes / 60) : "No working time");
    if (ride.waiting) parts.push("Waited " + hoursLabel(ride.waiting / 60));
  }
  if (shows.method && ride.methods.length) parts.push(ride.methods.join(", "));
  return parts.filter((part): part is string => !!part);
}

/** A note as short as a PDF line under a ride can carry it. */
export function shortNote(note: string, max = 280): string {
  const flat = note.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + "…" : flat;
}
