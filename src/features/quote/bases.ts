import { useEmptyDrive, type Drive, type EmptyDrive } from "../fares";
import type { Base, Bases } from "./adjust";
import type { EmptyDrives } from "./ownRate";

export type BaseEnd = "start" | "end";
export type BaseDrive = EmptyDrive & { base: Base | null; ask: (base?: Base) => void };
export type BaseDrives = Record<BaseEnd, BaseDrive>;

/**
 * The drives a quote's bases add: from the start base to the pickup, and to the end base from where the trip ends
 * (the pickup again on a round trip). Kept ones show at once; Google is only asked on a press.
 */
export function useBaseDrives({ from, to, round, bases = {} }: { from: string; to: string; round: boolean; bases?: Bases }): BaseDrives {
  const last = round ? from : to;
  const start = useEmptyDrive(bases.start?.address, from);
  const end = useEmptyDrive(last, bases.end?.address);
  return {
    start: { ...start, base: bases.start ?? null, ask: base => start.ask(base?.address ?? bases.start?.address, from) },
    end: { ...end, base: bases.end ?? null, ask: base => end.ask(last, base?.address ?? bases.end?.address) },
  };
}

const driveOf = (end: BaseDrive) => (end.base && end.state === "ready" ? end.drive : null);

/** The drives that are in, for what the trip costs. */
export const emptyDrives = (drives: BaseDrives): EmptyDrives => ({ start: driveOf(drives.start), end: driveOf(drives.end) });

export type MapTotals = { miles: number; minutes: number; tolls: number };

/** The whole outing, base to base: the trip (both ways on a round trip) and the empty drives that are in. */
export function outing(trip: Drive, round: boolean, { start, end }: EmptyDrives): MapTotals {
  const legs = [start, end].filter(drive => drive != null);
  const sum = (own: number, of: (drive: Drive) => number, unit: number) => Math.round(legs.reduce((total, drive) => total + of(drive), own) * unit) / unit;
  return {
    miles: sum(trip.miles * (round ? 2 : 1), drive => drive.miles, 10),
    minutes: sum(trip.minutes * (round ? 2 : 1), drive => drive.minutes, 1),
    tolls: sum(round ? trip.tolls : trip.tolls_out ?? trip.tolls, drive => drive.tolls_out ?? drive.tolls, 100),
  };
}

type Point = [number, number];

/** Where an empty drive meets its base: the end of its road away from the trip's stop, as a kept road may run either way. */
export function farEnd(road: readonly Point[], stop: Point | undefined): Point | null {
  const a = road[0];
  const b = road[road.length - 1];
  if (!a || !b || !stop) return null;
  const away = (point: Point) => Math.hypot(point[0] - stop[0], point[1] - stop[1]);
  return away(a) > away(b) ? a : b;
}
