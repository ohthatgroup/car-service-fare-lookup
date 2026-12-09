import { supabase } from "../../lib/supabase";
import { orderStops } from "./optimize";
import { inRetryRound, openAt, type LngLat, type Marks, type Package, type Plan, type Stop } from "./plan";

/* ---------- Reading a CSV ---------- */

/** A spreadsheet saved as CSV, as rows of cells: quoted cells, commas, semicolons or tabs, any line ending. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map(d => [d, firstLine.split(d).length] as const);
  const delimiter = counts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i] as string;
    if (quoted) {
      if (ch === "\"" && clean[i + 1] === "\"") { cell += "\""; i++; }
      else if (ch === "\"") quoted = false;
      else cell += ch;
    } else if (ch === "\"" && cell === "") quoted = true;
    else if (ch === delimiter) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some(value => value)) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(value => value)) rows.push(row);
  return rows;
}

export type Field = "name" | "address" | "address2" | "unit" | "city" | "state" | "zip" | "phone" | "pickup" | "dropoff";
const HEADERS: [Field, RegExp][] = [
  ["pickup", /pick ?-?up|origin|^from\b/],
  ["dropoff", /drop ?-?off|destination|^to\b|^dest\b/],
  ["unit", /^(apt|apartment|unit|suite|ste|floor|fl)\b|apt|unit/],
  ["address2", /address ?(line )?2|addr2|street ?2/],
  ["address", /address|street|addr|location|destination|delivery/],
  ["city", /city|town|borough|neighbou?rhood/],
  ["state", /^(state|province|st)$/],
  ["zip", /zip|postal|post code|postcode/],
  ["phone", /phone|mobile|cell|tel/],
  ["name", /name|recipient|customer|client|contact|person|passenger|rider|guest/],
];

export type CsvRow = { name: string; query: string; unit?: string; phone?: string; action?: "pickup" | "dropoff"; rider?: number };

/** The people and addresses in a CSV. Null when no column holds addresses. */
export function rowsFromCsv(table: string[][]): CsvRow[] | null {
  const [head = [], ...rest] = table;
  const columns = new Map<Field, number>();
  head.forEach((title, i) => {
    const t = title.toLowerCase().trim();
    const field = HEADERS.find(([key, pattern]) => !columns.has(key) && pattern.test(t))?.[0];
    if (field) columns.set(field, i);
  });
  // A passenger list: each line is a rider, picked up at one address and dropped off at the other.
  if (columns.has("pickup") && columns.has("dropoff")) {
    const cell = (row: string[], field: Field) => (row[columns.get(field) ?? -1] ?? "").trim();
    const place = (row: string[]) => [cell(row, "city"), [cell(row, "state"), cell(row, "zip")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const withPlace = (street: string, row: string[]) => (place(row) && !/,/.test(street) ? street + ", " + place(row) : street);
    return rest.flatMap((row, k) => {
      const from = cell(row, "pickup"), to = cell(row, "dropoff");
      if (!from || !to) return [];
      const name = cell(row, "name") || "Rider " + (k + 1);
      const phone = cell(row, "phone");
      const extra = phone ? { phone } : {};
      return [
        { name, query: withPlace(from, row), action: "pickup" as const, rider: k + 1, ...extra },
        { name, query: withPlace(to, row), action: "dropoff" as const, rider: k + 1, ...extra },
      ];
    });
  }
  const hasHeader = columns.has("address");
  // No headings: the column that most looks like street addresses (a number, then words).
  if (!hasHeader) {
    const width = Math.max(...table.map(r => r.length));
    let best = -1, bestScore = 0;
    for (let c = 0; c < width; c++) {
      const score = table.filter(r => /^\d+[A-Za-z]?(-\d+)?\s+\S+/.test(r[c] ?? "")).length;
      if (score > bestScore) [best, bestScore] = [c, score];
    }
    if (best < 0 || bestScore < table.length / 2) return null;
    columns.clear();
    columns.set("address", best);
    const nameCol = [...Array(width).keys()].find(c => c !== best && table.every(r => !/\d{3}/.test(r[c] ?? "")));
    if (nameCol !== undefined) columns.set("name", nameCol);
    const phoneCol = [...Array(width).keys()].find(c => table.filter(r => /^\+?[\d\s().-]{10,}$/.test(r[c] ?? "")).length > table.length / 2);
    if (phoneCol !== undefined) columns.set("phone", phoneCol);
  }
  const body = hasHeader ? rest : table;
  const get = (row: string[], field: Field) => {
    const i = columns.get(field);
    return i === undefined ? "" : (row[i] ?? "").trim();
  };
  return body.flatMap(row => {
    let street = get(row, "address");
    if (!street) return [];
    let unit = get(row, "unit") || get(row, "address2");
    // A unit written into the address goes to its own line.
    const inline = /[\s,]+(?:apt\.?|apartment|unit|suite|ste\.?|#)\s*([\w-]+)\s*$/i.exec(street);
    if (inline) {
      unit ||= inline[1] ?? "";
      street = street.slice(0, inline.index);
    }
    const place = [get(row, "city"), [get(row, "state"), get(row, "zip")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const query = place && !street.toLowerCase().includes(place.toLowerCase()) ? street + ", " + place : street;
    const phone = get(row, "phone");
    return [{ name: get(row, "name") || street, query, ...(unit ? { unit: unit.replace(/^(apt|unit|#)\s*/i, "") } : {}), ...(phone ? { phone } : {}) }];
  });
}

/* ---------- Street data ---------- */

async function call<T>(body: object): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Signed out");
  const response = await fetch("/api/deliveries", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("Street data " + response.status);
  return response.json() as Promise<T>;
}

export type Found = { at: LngLat; label: string; place: string } | null;

/** Each address on the map, or null where it couldn't be found. Asks in groups, reporting how many are done. */
export async function lookUpAddresses(queries: string[], near: LngLat | null, onProgress?: (done: number) => void): Promise<Found[]> {
  const out: Found[] = [];
  for (let i = 0; i < queries.length; i += 40) {
    const { found } = await call<{ found: Found[] }>({ kind: "addresses", addresses: queries.slice(i, i + 40), near });
    out.push(...found);
    onProgress?.(out.length);
  }
  return out;
}

/** Driving seconds between the points, on real streets; null when they can't be had (too many, or no signal). */
export async function drivingTimes(points: LngLat[]): Promise<(number | null)[][] | null> {
  if (points.length < 2 || points.length > 100) return null;
  try {
    return (await call<{ times: (number | null)[][] }>({ kind: "times", points })).times;
  } catch {
    return null;
  }
}

/** The drive through the points, one line per leg; null when it can't be had. */
export async function drivingLegs(points: LngLat[]): Promise<LngLat[][] | null> {
  if (points.length < 2) return null;
  try {
    const legs: LngLat[][] = [];
    // A long run is asked for in pieces that share their ends.
    for (let i = 0; i < points.length - 1; i += 90) {
      legs.push(...(await call<{ legs: LngLat[][] }>({ kind: "legs", points: points.slice(i, i + 91) })).legs);
    }
    return legs;
  } catch {
    return null;
  }
}

/* ---------- Building and reordering a plan ---------- */

const streetOf = (label: string) => label.replace(/^[\d-]+[A-Za-z]?\s+/, "");
const thin = (line: LngLat[], max = 60): LngLat[] => {
  if (line.length <= max) return line;
  const step = (line.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => line[Math.round(i * step)] as LngLat);
};

/** Stops from the rows that were found: everyone at one building is one stop. */
export function stopsFromRows(rows: CsvRow[], found: Found[]): Stop[] {
  const stops = new Map<string, Stop>();
  let id = 0;
  rows.forEach((row, i) => {
    const place = found[i];
    if (!place) return;
    // Pickups and drop-offs are kept to their own stops, so a rider's pickup can always come first.
    const key = (row.action ?? "") + "|" + place.label.toLowerCase() + "@" + place.at.map(v => v.toFixed(4)).join(",");
    const item: Package = { id: ++id, name: row.name, ...(row.unit ? { unit: row.unit } : {}), ...(row.phone ? { phone: row.phone } : {}),
      ...(row.action ? { action: row.action } : {}), ...(row.rider ? { rider: row.rider } : {}) };
    const stop = stops.get(key);
    if (stop) stop.packages.push(item);
    else stops.set(key, { n: stops.size + 1, label: place.label, at: place.at, packages: [item] });
  });
  return [...stops.values()];
}

/**
 * Orders a plan's open stops for the drive from here: the stops already done keep their place at the front, then the
 * rest in the best order found, `first` leading when given. Lines for the drive are added when the streets can be read.
 */
export async function reorder(plan: Plan, marks: Marks, { first, here }: { first?: Stop | null; here?: LngLat | null }): Promise<Plan> {
  const retry = inRetryRound(plan, marks);
  const done = plan.stops.filter(stop => !openAt(stop, marks, retry).length && stop !== first);
  const open = plan.stops.filter(stop => !done.includes(stop));
  const lastDone = done[done.length - 1];
  const start = here ?? lastDone?.at ?? plan.start?.at ?? null;
  const points = open.map(stop => stop.at);
  const times = await drivingTimes(start ? [...points, start] : points);
  const firstIndex = first ? open.indexOf(first) : -1;
  // A rider still to be picked up is picked up before they're dropped off.
  const pickupAt = new Map<number, number>();
  open.forEach((stop, i) => stop.packages.forEach(item => {
    if (item.action === "pickup" && item.rider && !marks.has(item.id)) pickupAt.set(item.rider, i);
  }));
  const before = open.flatMap((stop, i) => stop.packages.flatMap(item => {
    const from = item.action === "dropoff" && item.rider ? pickupAt.get(item.rider) : undefined;
    return from !== undefined && from !== i ? [[from, i] as const] : [];
  }));
  const order = orderStops({ points, streets: open.map(stop => streetOf(stop.label)), start, first: firstIndex >= 0 ? firstIndex : null, times, before, budgetMs: 2500 });
  const ordered = order.map(i => open[i] as Stop);
  const legs = await drivingLegs(start ? [start, ...ordered.map(stop => stop.at)] : ordered.map(stop => stop.at));
  const stops = [
    ...done,
    ...ordered.map((stop, k) => {
      const leg = start ? legs?.[k] : k ? legs?.[k - 1] : undefined;
      const rest: Stop = { ...stop };
      delete rest.leg;
      return leg && leg.length > 1 ? { ...rest, leg: thin(leg) } : rest;
    }),
  ].map((stop, k) => ({ ...stop, n: k + 1 }));
  return { ...plan, stops };
}
