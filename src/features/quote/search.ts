import { placeKey, type Catalog } from "../fares";

export type PlaceHit = { place: string; matchedName: string | null };

/** Places matching what the driver typed: exact names first, then names that start with it, then any match. */
export function searchPlaces(catalog: Catalog, query: string, exclude?: string, personal: Record<string, string> = {}): PlaceHit[] {
  const key = placeKey(query);
  if (!key) return [];
  const hits: (PlaceHit & { score: number; hasFare: boolean })[] = [];
  for (const place of catalog.places) {
    if (place === exclude) continue;
    const names = [place, ...catalog.aliasesFor(place), ...Object.keys(personal).filter(alias => personal[alias] === place)];
    const exact = names.find(name => placeKey(name) === key);
    const prefix = exact ?? names.find(name => placeKey(name).startsWith(key));
    const partial = prefix ?? names.find(name => placeKey(name).includes(key));
    if (!partial) continue;
    const score = exact ? 0 : prefix ? 1 : 2;
    hits.push({ place, matchedName: partial === place ? null : partial, score, hasFare: !!(exclude && catalog.exactFare(exclude, place)) });
  }
  return hits
    .sort((a, b) => a.score - b.score || Number(b.hasFare) - Number(a.hasFare) || a.place.localeCompare(b.place))
    .map(({ place, matchedName }) => ({ place, matchedName }));
}
