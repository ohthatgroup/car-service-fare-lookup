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

const ADDRESSES = "fl2_picked_addresses";
const ADDRESS_LIMIT = 50;

/** Addresses picked from Google on this phone, newest first, so they match while typing without asking Google again. */
export function readPickedAddresses(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ADDRESSES) ?? "[]");
    return Array.isArray(value) ? value.filter((row): row is string => typeof row === "string").slice(0, ADDRESS_LIMIT) : [];
  } catch {
    return [];
  }
}

export function rememberPickedAddress(label: string): void {
  const next = [label, ...readPickedAddresses().filter(row => row.toLowerCase() !== label.toLowerCase())].slice(0, ADDRESS_LIMIT);
  try { localStorage.setItem(ADDRESSES, JSON.stringify(next)); } catch { /* private mode: a convenience */ }
}

/** Drops an address from this phone's picked list, so it stops matching while typing. */
export function forgetPickedAddress(label: string): string[] {
  const next = readPickedAddresses().filter(row => row.toLowerCase() !== label.toLowerCase());
  try { localStorage.setItem(ADDRESSES, JSON.stringify(next)); } catch { /* private mode: a convenience */ }
  return next;
}
