import { printedMoney } from "../../lib/money";
import { placeKey, type Catalog } from "../fares";

export type DropoffGroup = { title: string; rows: { place: string; price: string }[] };

export const REVERSE_GROUP = "Bases with a price from here";

/**
 * Every stop with a price from the pickup, grouped as on the printed sheet.
 * A stop shows once: its own sheet row wins over a base that prices the trip
 * the other way, so Lakewood isn't listed under Long Distance and again below.
 */
export function dropoffGroups(catalog: Catalog, pickup: string): DropoffGroup[] {
  const resolved = catalog.resolvePlace(pickup);
  const rows = catalog.destinationsFrom(resolved);
  const forward = rows.filter(fare => fare.from_place === resolved);
  const reverse = rows.filter(fare => fare.from_place !== resolved);
  const seen = new Set<string>();
  const groups = new Map<string, DropoffGroup["rows"]>();
  const add = (title: string, place: string, price: string) => {
    const key = placeKey(place);
    if (seen.has(key)) return;
    seen.add(key);
    const list = groups.get(title) ?? [];
    list.push({ place, price: printedMoney(price) });
    groups.set(title, list);
  };
  for (const fare of forward) add(fare.category || "Other", fare.to_place, fare.price);
  for (const fare of reverse) add(REVERSE_GROUP, fare.from_place, fare.price);
  return [...groups].map(([title, list]) => ({ title, rows: list }));
}
