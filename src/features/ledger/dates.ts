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

/**
 * The driver's day, New York time, from Settings > Day: the work day starts at `dayStartsAt` (a drive or a job before
 * it belongs to the night before), and from `nightStartsAt` a day is winding down (overnight drives, closing out).
 */
let hours = { dayStartsAt: 4, nightStartsAt: 20 };
export const dayStartsAt = () => hours.dayStartsAt;
export const nightStartsAt = () => hours.nightStartsAt;
/** Sets the day's hours from the driver's settings; anything missing or out of range keeps 4 AM and 8 PM. */
export function setWorkHours(settings: { dayStartsAt?: number | null; nightStartsAt?: number | null } | undefined) {
  const hour = (value: number | null | undefined, min: number, max: number, fallback: number) =>
    value != null && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
  hours = { dayStartsAt: hour(settings?.dayStartsAt, 0, 8, 4), nightStartsAt: hour(settings?.nightStartsAt, 16, 23, 20) };
}

/** The work day an instant belongs to, as YYYY-MM-DD: its New York date, or the day before when it's before the day starts. */
export function workDay(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  const date = part("year") + "-" + part("month") + "-" + part("day");
  if (Number(part("hour")) >= dayStartsAt()) return date;
  const day = new Date(date + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
