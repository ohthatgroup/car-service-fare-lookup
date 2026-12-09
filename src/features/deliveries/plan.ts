import { z } from "zod";

/** A point as [longitude, latitude]. */
export type LngLat = [number, number];

const point = z.tuple([z.number(), z.number()]);

export const Package = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  /** The building, when a stop covers more than one. */
  door: z.string().optional(),
  unit: z.string().optional(),
  phone: z.string().optional(),
  /** The entrance is hard to find. */
  entrance: z.boolean().optional(),
  /** On a passenger run: picking the rider up or dropping them off. */
  action: z.enum(["pickup", "dropoff"]).optional(),
  /** On a passenger run: the rider, shared by their pickup and drop-off. */
  rider: z.number().int().positive().optional(),
});
export type Package = z.infer<typeof Package>;

export const Stop = z.object({
  /** Driving order, from 1. */
  n: z.number().int().positive(),
  label: z.string(),
  at: point,
  packages: z.array(Package).min(1),
  /** The drive from the stop before, as drawn on the map. */
  leg: z.array(point).optional(),
});
export type Stop = z.infer<typeof Stop>;

export const Plan = z.object({
  start: z.object({ label: z.string(), at: point }).optional(),
  stops: z.array(Stop).min(1),
});
export type Plan = z.infer<typeof Plan>;

export type Run = { id: string; name: string; runDate: string; finishedAt: string | null; plan: Plan };

export const REASONS = ["No answer", "Wrong address", "Refused", "Building locked", "Other"] as const;

export type Mark = {
  packageId: number;
  status: "delivered" | "missed";
  reason?: string | null;
  note?: string | null;
  retry?: boolean;
  hasPhoto?: boolean;
  markedAt: string;
};
export type Marks = ReadonlyMap<number, Mark>;

export const packagesOf = (plan: Plan) => plan.stops.flatMap(stop => stop.packages);

/** A package still to do: never marked, or not delivered and set to try again once the rest are done. */
const unmarked = (marks: Marks, id: number) => !marks.has(id);
const retrying = (marks: Marks, id: number) => {
  const mark = marks.get(id);
  return mark?.status === "missed" && !!mark.retry;
};

/** Whether the run is in its last round: every package marked, some set to try again. */
export function inRetryRound(plan: Plan, marks: Marks): boolean {
  const all = packagesOf(plan);
  return all.every(item => !unmarked(marks, item.id)) && all.some(item => retrying(marks, item.id));
}

/** The packages a stop still has to do, in this round. */
export function openAt(stop: Stop, marks: Marks, retryRound: boolean): Package[] {
  return stop.packages.filter(item => (retryRound ? retrying(marks, item.id) : unmarked(marks, item.id)));
}

export function remainingStops(plan: Plan, marks: Marks): Stop[] {
  const retryRound = inRetryRound(plan, marks);
  return plan.stops.filter(stop => openAt(stop, marks, retryRound).length > 0);
}

/** Metres between two points. */
export function distance([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

/**
 * The stop to do next, after `from` (the stop just finished). After a stop taken in its planned order, the plan
 * goes on: the next stop after it that's still to do. After a stop picked out of order, the closest stop still to do.
 * With nothing finished yet, the first stop still to do.
 */
export function nextStop(plan: Plan, marks: Marks, from: { n: number; picked: boolean } | null): Stop | null {
  const left = remainingStops(plan, marks);
  if (!left.length) return null;
  const origin = from ? plan.stops.find(stop => stop.n === from.n) : undefined;
  if (!origin) return left[0] ?? null;
  if (from?.picked) {
    return left.reduce((best, stop) => (distance(origin.at, stop.at) < distance(origin.at, best.at) ? stop : best));
  }
  return left.find(stop => stop.n > origin.n) ?? left[0] ?? null;
}

/** The stop of the most recent mark: where the driver last was. */
export function lastMarkedStop(plan: Plan, marks: Marks): Stop | null {
  let latest: Mark | null = null;
  for (const mark of marks.values()) if (!latest || mark.markedAt > latest.markedAt) latest = mark;
  if (!latest) return null;
  const id = latest.packageId;
  return plan.stops.find(stop => stop.packages.some(item => item.id === id)) ?? null;
}

export type Tally = { total: number; marked: number; delivered: number; missed: number; firstAt: string | null; lastAt: string | null };

export function tally(plan: Plan, marks: Marks): Tally {
  const ids = new Set(packagesOf(plan).map(item => item.id));
  let delivered = 0, missed = 0, firstAt: string | null = null, lastAt: string | null = null;
  for (const mark of marks.values()) {
    if (!ids.has(mark.packageId)) continue;
    if (mark.status === "delivered") delivered++;
    else missed++;
    if (!firstAt || mark.markedAt < firstAt) firstAt = mark.markedAt;
    if (!lastAt || mark.markedAt > lastAt) lastAt = mark.markedAt;
  }
  return { total: ids.size, marked: delivered + missed, delivered, missed, firstAt, lastAt };
}

/** The address of a package as one line: its building, or the stop's, and its unit. */
export function addressOf(stop: Stop, item: Package): string {
  return (item.door ?? stop.label) + (item.unit ? " · Unit " + item.unit : "");
}

export function formatPhone(phone: string): string {
  return phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");
}

/** What the check on a row means: delivered, or a rider picked up or dropped off. */
export const doneWord = (item: Package) => (item.action === "pickup" ? "Picked up" : item.action === "dropoff" ? "Dropped off" : "Delivered");
export const notDoneWord = (item: Package) => (item.action === "pickup" ? "Not picked up" : item.action === "dropoff" ? "Not dropped off" : "Not delivered");
