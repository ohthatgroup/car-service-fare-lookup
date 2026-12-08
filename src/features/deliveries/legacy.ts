// The first delivery run was built outside the app as one page, with the stops written into it and progress kept
// in the phone's storage. This reads that page into a plan, and the phone's progress into marks, so the run carries
// on here with nothing lost.
import type { LngLat, Mark, Plan, Stop } from "./plan";

type OldPerson = { id: number; unit?: string; name: string; phone?: string };
type OldDoor = { a: string; z?: string; pinCheck?: boolean; people: OldPerson[] };
type OldStop = { n: number; anchor: string; zip?: string; doors: OldDoor[] };
type OldMap = { pins: number[][] };
type OldTurns = { project: [number, number, number, number]; legs: { line: number[][] }[] };

/** The JSON a page script assigns to `window.<name>`. */
function data<T>(html: string, name: string): T {
  const start = new RegExp("window\\." + name + "\\s*=\\s*").exec(html);
  if (!start) throw new Error("This run page has no " + name);
  const from = start.index + start[0].length;
  // The value runs to the end of its script, however the page spaces it.
  const end = /;?\s*<\/script>/.exec(html.slice(from));
  return JSON.parse(html.slice(from, end ? from + end.index : undefined)) as T;
}

/** Keeps a drawn line short: at most `max` points, ends kept. */
function thin(points: LngLat[], max: number): LngLat[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)] ?? points[points.length - 1] ?? [0, 0]);
}

/** Reads the old run page into a plan. Positions are turned back from the page's own drawing units into longitude and latitude. */
export function planFromPage(html: string): Plan {
  const route = data<OldStop[]>(html, "BROOKLYN_ROUTE");
  const map = data<OldMap>(html, "RUN_MAP");
  const turns = data<OldTurns>(html, "RUN_TURNS");
  const [ax, bx, ay, by] = turns.project;
  const toLngLat = ([x = 0, y = 0]: number[]): LngLat => [Math.round(((x - bx) / ax) * 1e6) / 1e6, Math.round(((y - by) / ay) * 1e6) / 1e6];
  const stops: Stop[] = route.map(stop => {
    const many = stop.doors.length > 1;
    const leg = turns.legs[stop.n - 1]?.line;
    return {
      n: stop.n,
      label: stop.anchor,
      at: toLngLat(map.pins[stop.n] ?? [0, 0]),
      packages: stop.doors.flatMap(door => door.people.map(person => ({
        id: person.id,
        name: person.name,
        ...(many ? { door: door.a } : {}),
        ...(person.unit ? { unit: person.unit } : {}),
        ...(person.phone ? { phone: person.phone } : {}),
        ...(door.pinCheck ? { entrance: true } : {}),
      }))),
      ...(leg && leg.length > 1 ? { leg: thin(leg.map(toLngLat), 40) } : {}),
    };
  });
  const start = map.pins[0];
  return { ...(start ? { start: { label: "Start", at: toLngLat(start) } } : {}), stops };
}

type OldOutcome = { status?: unknown; at?: unknown; note?: unknown; photo?: unknown };
type OldProgress = { done?: unknown; outcomes?: Record<string, OldOutcome> };

/** The marks the old page kept on this phone, with the key of each one's photo, if any. */
export function marksFromProgress(raw: string | null, ids: ReadonlySet<number>, fallbackAt: string): { mark: Mark; photoKey: string | null }[] {
  if (!raw) return [];
  let progress: OldProgress;
  try {
    progress = JSON.parse(raw) as OldProgress;
  } catch {
    return [];
  }
  const out = new Map<number, { mark: Mark; photoKey: string | null }>();
  for (const id of Array.isArray(progress.done) ? progress.done : []) {
    if (typeof id === "number" && ids.has(id)) out.set(id, { mark: { packageId: id, status: "delivered", markedAt: fallbackAt }, photoKey: null });
  }
  for (const [key, entry] of Object.entries(progress.outcomes ?? {})) {
    const id = Number(key);
    if (!ids.has(id) || !entry || (entry.status !== "delivered" && entry.status !== "missed")) continue;
    const at = typeof entry.at === "string" && Number.isFinite(Date.parse(entry.at)) ? entry.at : fallbackAt;
    const note = typeof entry.note === "string" ? entry.note.trim().slice(0, 600) : "";
    const photoKey = entry.status === "missed" && typeof entry.photo === "string" && /^[0-9a-f-]{36}$/i.test(entry.photo) ? entry.photo : null;
    out.set(id, { mark: { packageId: id, status: entry.status, markedAt: at, ...(note ? { note } : {}) }, photoKey });
  }
  return [...out.values()];
}

/** A photo the old page kept on this phone, as a JPEG data address, or null. */
export function oldPhoto(key: string): Promise<string | null> {
  return new Promise(resolve => {
    try {
      const open = indexedDB.open("brooklyn-run-proof");
      open.onerror = () => resolve(null);
      open.onupgradeneeded = () => {
        // The store was never made on this phone: nothing to read.
        open.transaction?.abort();
        resolve(null);
      };
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains("photos")) return resolve(null);
        const get = db.transaction("photos").objectStore("photos").get(key);
        get.onerror = () => resolve(null);
        get.onsuccess = () => {
          const blob = get.result as unknown;
          if (!(blob instanceof Blob)) return resolve(null);
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" && reader.result.startsWith("data:image/jpeg;base64,") ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        };
      };
    } catch {
      resolve(null);
    }
  });
}
