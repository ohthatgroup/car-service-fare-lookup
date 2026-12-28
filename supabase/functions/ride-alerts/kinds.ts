// Which alerts there are, which devices want them, and when a ride's is due. Shared with the app, so what Settings >
// Alerts shows is what gets sent.

/** Every kind of alert, and whether a device gets it before the driver has said. */
export const ALERT_KINDS = {
  headOut: true,
  noLeave: true,
  notPaid: false,
  flightLate: true,
  flightAir: true,
  flightTime: true,
  flightLanded: true,
} as const;
export type AlertKind = keyof typeof ALERT_KINDS;

/** The kind each of flight.ts's notices belongs to. */
export const FLIGHT_KINDS: Record<string, AlertKind> = { late: "flightLate", air: "flightAir", leave: "flightTime", landed: "flightLanded" };

/** Whether one kind is on in a device's picks; one the driver hasn't switched keeps its default. */
export function picked(alerts: unknown, kind: AlertKind): boolean {
  const pick = alerts && typeof alerts === "object" ? (alerts as Record<string, unknown>)[kind] : undefined;
  return typeof pick === "boolean" ? pick : ALERT_KINDS[kind];
}

/** Whether a device gets this kind: its alerts are on, and so is the kind. */
export const wants = (device: { alerts_on: boolean; alerts: unknown }, kind: AlertKind) => device.alerts_on && picked(device.alerts, kind);

/** A ride's own alert switched off (fl2_rides.alert_minutes). */
export const RIDE_ALERT_OFF = -1;

/** How many minutes before leaving a ride's alert comes: its own setting, else the driver's; null when this ride has none. */
export function rideLead(own: number | null | undefined, lead: number): number | null {
  if (own == null) return lead;
  return own < 0 ? null : own;
}

/** The hour, New York time, the Not paid alert goes out: the morning after. */
export const NOT_PAID_HOUR = 9;

/** The New York date and hour of an instant. */
export function newYork(now: number): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(now));
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return { date: part("year") + "-" + part("month") + "-" + part("day"), hour: Number(part("hour")) };
}

/** The day before a date, "2026-12-27" for "2026-12-28". */
export const dayBefore = (date: string) => new Date(Date.parse(date + "T12:00:00Z") - 24 * 60 * 60_000).toISOString().slice(0, 10);

type Job = { id: string; fare: number | string | null; customer: string | null; pickup: string | null; destination: string | null };

/** What's still to collect on these finished jobs, as one alert; null when they're all paid. */
export function notPaidNotice(jobs: readonly Job[], payments: readonly { job_id: string; amount: number | string }[]): { title: string; body: string } | null {
  const owed = jobs.flatMap(job => {
    const paid = payments.filter(payment => payment.job_id === job.id).reduce((sum, payment) => sum + Number(payment.amount), 0);
    const due = Math.round((Number(job.fare ?? 0) - paid) * 100) / 100;
    return due > 0 ? [{ due, who: job.customer?.trim() || job.destination?.trim() || job.pickup?.trim() || "" }] : [];
  });
  if (!owed.length) return null;
  const total = Math.round(owed.reduce((sum, job) => sum + job.due, 0) * 100) / 100;
  const names = [...new Set(owed.map(job => job.who).filter(Boolean))];
  const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? " +" + (names.length - 3) : "");
  return {
    title: owed.length === 1 ? "1 ride not paid" : owed.length + " rides not paid",
    body: "$" + (Number.isInteger(total) ? total : total.toFixed(2)) + (shown ? " · " + shown : ""),
  };
}
