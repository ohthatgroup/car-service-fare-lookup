import { placeKey } from "../fares";

export type RecentRoute = { from: string; to: string };
const KEY = "fl2_recent_routes";
const LIMIT = 6;

/** Routes quoted on this phone, newest first. Kept on the device only. */
export function readRecentRoutes(): RecentRoute[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value)
      ? value.filter((row): row is RecentRoute => typeof row?.from === "string" && typeof row?.to === "string").slice(0, LIMIT)
      : [];
  } catch {
    return [];
  }
}

export function rememberRoute(route: RecentRoute): RecentRoute[] {
  const same = (row: RecentRoute) => placeKey(row.from) === placeKey(route.from) && placeKey(row.to) === placeKey(route.to);
  const next = [route, ...readRecentRoutes().filter(row => !same(row))].slice(0, LIMIT);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: recents are a convenience */ }
  return next;
}
