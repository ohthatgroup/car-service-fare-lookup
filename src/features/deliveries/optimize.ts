import type { LngLat } from "./plan";

/**
 * Orders a run's stops the way a courier drives a dense city: short drives, as few turns as possible, never crossing
 * back over the path already driven, and one street worked to its end before the next (a zigzag through the grid).
 *
 * Several first orders are built (nearest next, street by street in a zigzag, strip by strip across the grid) and each is
 * improved by moving stops and reversing stretches, judged on one cost: driving time, plus a price on each turn and on
 * each crossing. The cheapest wins. Times come from real streets when known (one-way streets included); otherwise
 * from distance along the grid.
 */
export type OrderInput = {
  points: readonly LngLat[];
  /** Each stop's street, so a street is worked in one go. */
  streets?: readonly string[];
  /** Where the driver starts. */
  start?: LngLat | null;
  /** A stop that has to come first (one the driver chose). */
  first?: number | null;
  /** Driving seconds between points: stops in order, then the start last when there is one. */
  times?: readonly (readonly (number | null)[])[] | null;
  /** Pairs [a, b]: stop a has to come before stop b (a rider's pickup before their drop-off). */
  before?: readonly (readonly [number, number])[];
  /** Stop working after this many milliseconds. */
  budgetMs?: number;
};

/** Seconds a turn costs, and a U-turn, and a crossing. */
const TURN = 25;
const U_TURN = 60;
const CROSSING = 90;
/** Driving speed for a grid estimate, in meters a second (about 13 mph through city streets). */
const SPEED = 5.8;

type Xy = [number, number];

export function orderStops(input: OrderInput): number[] {
  const n = input.points.length;
  if (n <= 1) return n ? [0] : [];
  const deadline = Date.now() + (input.budgetMs ?? 1500);
  const all: LngLat[] = [...input.points, ...(input.start ? [input.start] : [])];
  const startIndex = input.start ? n : null;
  const xy = planar(all);
  const angle = gridAngle(xy.slice(0, n));
  const grid = xy.map(p => rotate(p, -angle));
  const time = (a: number, b: number): number => {
    const known = input.times?.[a]?.[b];
    if (typeof known === "number" && Number.isFinite(known)) return known;
    const [ax, ay] = grid[a] as Xy;
    const [bx, by] = grid[b] as Xy;
    return (Math.abs(ax - bx) + Math.abs(ay - by)) / SPEED;
  };

  const withStart = (order: readonly number[]) => (startIndex === null ? order : [startIndex, ...order]);
  /** Driving time and turns: quick to work out, so it steers the search. */
  const drive = (order: readonly number[]): number => {
    const path = withStart(order);
    let total = 0;
    for (let i = 1; i < path.length; i++) total += time(path[i - 1] as number, path[i] as number);
    for (let i = 1; i + 1 < path.length; i++) total += turnCost(xy[path[i - 1] as number] as Xy, xy[path[i] as number] as Xy, xy[path[i + 1] as number] as Xy);
    return total;
  };
  const before = input.before ?? [];
  /** An order that drops a rider off before picking them up is never worth taking. */
  const broken = (order: readonly number[]): number => {
    if (!before.length) return 0;
    const place = new Map(order.map((stop, k) => [stop, k]));
    return before.filter(([a, b]) => (place.get(a) ?? 0) > (place.get(b) ?? 0)).length * 1e7;
  };
  const steer = (order: readonly number[]) => drive(order) + broken(order);
  /** The full cost, with a price on every crossing. */
  const cost = (order: readonly number[]): number => steer(order) + crossings(withStart(order).map(i => xy[i] as Xy)) * CROSSING;

  const fixed = input.first ?? null;
  const pinFirst = (order: number[]) => (fixed === null ? order : [fixed, ...order.filter(i => i !== fixed)]);
  const seeds: number[][] = [];
  const origin = fixed ?? startIndex;
  seeds.push(nearestNext(n, time, origin));
  for (const flip of [false, true]) {
    if (input.streets) seeds.push(streetZigzag(n, grid, input.streets, flip, origin));
    for (const band of [70, 140, 260]) seeds.push(strips(n, grid, band, flip, origin));
  }

  let best: number[] = [];
  let bestCost = Infinity;
  for (const seed of seeds) {
    const order = uncross(improve(keepRiders(pinFirst(seed), before, fixed), steer, fixed !== null, deadline), cost, withStart, xy, fixed !== null, deadline);
    const c = cost(order);
    if (c < bestCost) [best, bestCost] = [order, c];
    if (Date.now() > deadline) break;
  }
  return best;
}

/** The total the order would cost, for comparing orders (tests and the run screen). */
export function crossingsOf(points: readonly LngLat[], order: readonly number[]): number {
  const xy = planar(points);
  return crossings(order.map(i => xy[i] as Xy));
}

/** Meters east and north of the first point. */
function planar(points: readonly LngLat[]): Xy[] {
  const [lng0, lat0] = points[0] ?? [0, 0];
  const k = Math.cos((lat0 * Math.PI) / 180);
  return points.map(([lng, lat]) => [(lng - lng0) * 111320 * k, (lat - lat0) * 110540]);
}
const rotate = ([x, y]: Xy, a: number): Xy => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** The way the streets run here: the turn of the axes that makes the stops line up best with them. */
function gridAngle(points: Xy[]): number {
  let best = 0;
  let bestScore = Infinity;
  for (let deg = 0; deg < 90; deg += 3) {
    const a = (deg * Math.PI) / 180;
    const turned = points.map(p => rotate(p, -a));
    let score = 0;
    for (let i = 0; i < turned.length; i++) {
      let near = Infinity;
      for (let j = 0; j < turned.length; j++) {
        if (i === j) continue;
        const [ax, ay] = turned[i] as Xy;
        const [bx, by] = turned[j] as Xy;
        near = Math.min(near, Math.min(Math.abs(ax - bx), Math.abs(ay - by)) + 0.15 * Math.hypot(ax - bx, ay - by));
      }
      if (Number.isFinite(near)) score += near;
    }
    if (score < bestScore) [best, bestScore] = [a, score];
  }
  return best;
}

function turnCost(a: Xy, b: Xy, c: Xy): number {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const [vx, vy] = [c[0] - b[0], c[1] - b[1]];
  const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
  // Next door (same building or across the street) needs no turn.
  if (lu < 25 || lv < 25) return 0;
  const cos = (ux * vx + uy * vy) / (lu * lv);
  if (cos > 0.85) return 0;
  return cos < -0.6 ? U_TURN : TURN;
}

function crossings(path: Xy[]): number {
  let count = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    for (let j = i + 2; j + 1 < path.length; j++) {
      if (cross(path[i] as Xy, path[i + 1] as Xy, path[j] as Xy, path[j + 1] as Xy)) count++;
    }
  }
  return count;
}
function cross(a: Xy, b: Xy, c: Xy, d: Xy): boolean {
  const side = (p: Xy, q: Xy, r: Xy) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function nearestNext(n: number, time: (a: number, b: number) => number, origin: number | null): number[] {
  const left = new Set(Array.from({ length: n }, (_, i) => i));
  const order: number[] = [];
  let at = origin;
  if (at !== null && at < n) { left.delete(at); order.push(at); }
  if (at === null) {
    at = [...left][0] ?? 0;
    left.delete(at);
    order.push(at);
  }
  while (left.size) {
    let next = -1;
    let nearest = Infinity;
    for (const i of left) {
      const t = time(at, i);
      if (t < nearest) [next, nearest] = [i, t];
    }
    left.delete(next);
    order.push(next);
    at = next;
  }
  return order;
}

/** Street by street across the grid, each street driven end to end, the next one back the other way. */
function streetZigzag(n: number, grid: Xy[], streets: readonly string[], flip: boolean, origin: number | null): number[] {
  const groups = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const key = (streets[i] ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() || "#" + i;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const axis = (i: number) => (grid[i] as Xy)[flip ? 1 : 0];
  const across = (i: number) => (grid[i] as Xy)[flip ? 0 : 1];
  const lines = [...groups.values()].map(stops => ({ stops, across: stops.reduce((s, i) => s + across(i), 0) / stops.length }));
  lines.sort((a, b) => a.across - b.across);
  const order = lines.flatMap((line, k) => [...line.stops].sort((a, b) => (k % 2 ? axis(b) - axis(a) : axis(a) - axis(b))));
  return fromOrigin(order, grid, origin);
}

/** Strips across the grid, each driven end to end and the next back the other way. */
function strips(n: number, grid: Xy[], width: number, flip: boolean, origin: number | null): number[] {
  const along = (i: number) => (grid[i] as Xy)[flip ? 1 : 0];
  const across = (i: number) => (grid[i] as Xy)[flip ? 0 : 1];
  const ids = Array.from({ length: n }, (_, i) => i);
  const low = Math.min(...ids.map(across));
  const band = (i: number) => Math.floor((across(i) - low) / width);
  ids.sort((a, b) => band(a) - band(b) || (band(a) % 2 ? along(b) - along(a) : along(a) - along(b)));
  return fromOrigin(ids, grid, origin);
}

/** The same order, driven from whichever end is nearer the driver. */
function fromOrigin(order: number[], grid: Xy[], origin: number | null): number[] {
  if (origin === null || !order.length) return order;
  const o = grid[origin] as Xy;
  const d = (i: number) => Math.hypot((grid[i] as Xy)[0] - o[0], (grid[i] as Xy)[1] - o[1]);
  return d(order[order.length - 1] as number) < d(order[0] as number) ? [...order].reverse() : order;
}

/** Moves single stops and short runs of stops, and reverses stretches, while any of it lowers the cost. */
function improve(start: number[], cost: (order: readonly number[]) => number, keepFirst: boolean, deadline: number): number[] {
  let order = start;
  let current = cost(order);
  const from = keepFirst ? 1 : 0;
  let better = true;
  while (better && Date.now() < deadline) {
    better = false;
    // Reverse a stretch.
    for (let i = from; i < order.length - 1 && Date.now() < deadline; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const next = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        const c = cost(next);
        if (c < current - 0.01) { order = next; current = c; better = true; }
      }
    }
    // Move one, two or three stops in a row somewhere else, either way round.
    for (let size = 1; size <= 3; size++) {
      for (let i = from; i + size <= order.length && Date.now() < deadline; i++) {
        const piece = order.slice(i, i + size);
        const rest = [...order.slice(0, i), ...order.slice(i + size)];
        for (let k = from; k <= rest.length; k++) {
          if (k === i) continue;
          for (const part of size > 1 ? [piece, [...piece].reverse()] : [piece]) {
            const next = [...rest.slice(0, k), ...part, ...rest.slice(k)];
            const c = cost(next);
            if (c < current - 0.01) { order = next; current = c; better = true; break; }
          }
        }
      }
    }
  }
  return order;
}

/** Undoes each crossing by reversing the stretch between the two lines that cross, when that lowers the full cost. */
function uncross(start: number[], cost: (order: readonly number[]) => number, withStart: (order: readonly number[]) => readonly number[],
  xy: Xy[], keepFirst: boolean, deadline: number): number[] {
  let order = start;
  let current = cost(order);
  const offset = withStart([]).length;
  for (let round = 0; round < 50 && Date.now() < deadline; round++) {
    const path = withStart(order).map(i => xy[i] as Xy);
    let changed = false;
    outer: for (let i = 0; i + 1 < path.length; i++) {
      for (let j = i + 2; j + 1 < path.length; j++) {
        if (!cross(path[i] as Xy, path[i + 1] as Xy, path[j] as Xy, path[j + 1] as Xy)) continue;
        const a = i + 1 - offset, b = j - offset;
        if (a < (keepFirst ? 1 : 0)) continue;
        const next = [...order.slice(0, a), ...order.slice(a, b + 1).reverse(), ...order.slice(b + 1)];
        const c = cost(next);
        if (c < current - 0.01) { order = next; current = c; changed = true; break outer; }
      }
    }
    if (!changed) break;
  }
  return order;
}

/** The order with each stop that has to wait moved to just after the stops it waits for. */
function keepRiders(order: number[], before: readonly (readonly [number, number])[], fixed: number | null): number[] {
  if (!before.length) return order;
  const out = [...order];
  for (let round = 0; round < out.length; round++) {
    let moved = false;
    for (const [a, b] of before) {
      const ia = out.indexOf(a), ib = out.indexOf(b);
      if (ia < 0 || ib < 0 || ia < ib || b === fixed) continue;
      out.splice(ib, 1);
      out.splice(out.indexOf(a) + 1, 0, b);
      moved = true;
    }
    if (!moved) break;
  }
  return out;
}
