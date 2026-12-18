import { z } from "zod";

/** What a report can show or leave out, each switched on its own under Shows. */
export const SHOWS = ["fares", "paid", "times", "notes", "method", "costs"] as const;
export type Show = (typeof SHOWS)[number];
export type Shows = Record<Show, boolean>;

export const SHOW_LABELS: Record<Show, string> = {
  fares: "Fares and totals",
  paid: "Paid and due",
  times: "Times and waiting",
  notes: "Notes",
  method: "Payment method",
  costs: "Costs and take-home",
};

/** As a link keeps it; an older link without it shows what it always did. */
export const ShowsSchema = z.object(Object.fromEntries(SHOWS.map(key => [key, z.boolean()])) as Record<Show, z.ZodBoolean>);

/** Everything a report showed before Shows, with nothing new added. */
export const EVERYTHING: Shows = { fares: true, paid: true, times: true, notes: true, method: true, costs: true };

/** A report no customer's choice applies to: everything but notes, which are working notes. */
export const DEFAULT_SHOWS: Shows = { ...EVERYTHING, notes: false };

/** The switches a customer's report opens with: what was switched off for them, else the default. */
export function showsFor(hidden: Readonly<Record<string, readonly string[]>> | undefined, key: string | null): Shows {
  const off = key != null ? hidden?.[key] : undefined;
  if (!off) return { ...DEFAULT_SHOWS };
  return Object.fromEntries(SHOWS.map(show => [show, !off.includes(show)])) as Shows;
}

/** The setting after one customer's switches change. */
export function withShows(hidden: Readonly<Record<string, readonly string[]>> | undefined, key: string, shows: Shows): Record<string, string[]> {
  return { ...Object.fromEntries(Object.entries(hidden ?? {}).map(([name, off]) => [name, [...off]])), [key]: SHOWS.filter(show => !shows[show]) };
}

/** "All", or how many of the six. */
export function showsLabel(shows: Shows): string {
  const on = SHOWS.filter(show => shows[show]).length;
  return on === SHOWS.length ? "All" : on + " of " + SHOWS.length;
}
