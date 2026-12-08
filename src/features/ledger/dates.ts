/** The business day in New York, as YYYY-MM-DD, whatever time zone the phone is set to. */
export function todayNY(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

/** A rental period runs from starts_on up to, not including, ends_before. */
export function rentalOn<T extends { starts_on: string; ends_before: string }>(rentals: readonly T[], date: string): T | null {
  return rentals.find(rental => rental.starts_on <= date && date < rental.ends_before) ?? null;
}

/** The work day starts at this hour, New York time: a drive or a job before it belongs to the night before. */
export const DAY_STARTS_AT = 4;

/** The work day an instant belongs to, as YYYY-MM-DD: its New York date, or the day before when it's before DAY_STARTS_AT. */
export function workDay(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  const date = part("year") + "-" + part("month") + "-" + part("day");
  if (Number(part("hour")) >= DAY_STARTS_AT) return date;
  const day = new Date(date + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
