const NY = "America/New_York";

/** How far New York's clock is ahead of UTC at an instant, in minutes (negative: behind). */
function offsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: NY, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  const wall = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return Math.round((wall - at.getTime()) / 60000);
}

/** The instant a New York date and clock time name, as ISO: "2026-12-15" and "14:55". */
export function nyInstant(date: string, time: string): string {
  const guess = new Date(date + "T" + time + ":00Z");
  let at = new Date(guess.getTime() - offsetMinutes(guess) * 60000);
  // Across a clock change the first guess can be an hour out; a second pass settles it.
  at = new Date(guess.getTime() - offsetMinutes(at) * 60000);
  return at.toISOString();
}

/** The New York clock time of an instant, "14:55", as a time field takes it. */
export function nyClock(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

/** The New York date of an instant, "2026-12-19", as a date field takes it. */
export function nyDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: NY, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** The New York clock time of an instant as people read it: "2:55 PM". */
export function nyTimeLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** When to leave: "2:10 PM", "~2:10 PM" when a place is known only by its town, "2:10 PM from Home" when the ride has no start. */
export function leaveLabel(ride: { leaveAt: string | null; leaveAbout: boolean; leaveFrom: string | null }): string | null {
  return ride.leaveAt ? (ride.leaveAbout ? "~" : "") + nyTimeLabel(ride.leaveAt) + (ride.leaveFrom ? " from " + ride.leaveFrom : "") : null;
}

/** A drive's total: "1 hr 5 min · 47 mi". */
export function driveLabel(legs: readonly { minutes: number; miles: number }[]): string {
  const minutes = legs.reduce((sum, leg) => sum + leg.minutes, 0);
  const miles = Math.round(legs.reduce((sum, leg) => sum + leg.miles, 0) * 10) / 10;
  const time = minutes >= 60 ? Math.floor(minutes / 60) + " hr" + (minutes % 60 ? " " + (minutes % 60) + " min" : "") : minutes + " min";
  return time + " · " + miles + " mi";
}
