import { FARE_ALIAS_GROUPS, placeKey } from "./aliases";
import type { BaseRule, CatalogData, FareRow, GridCell } from "./types";
import { setPricing } from "../pricing";

export type ZoneGrid = {
  base: string;
  rows: string[];
  cols: string[];
  price: (row: string, col: string) => string | undefined;
};

export type Catalog = {
  fares: FareRow[];
  /** Bases (where fare sheets start), most fares first. */
  topPlaces: string[];
  /** Every pickable place: bases first, then every sheet stop. */
  places: string[];
  rulesByBase: ReadonlyMap<string, BaseRule>;
  gridFor: (base: string) => ZoneGrid | null;
  zoneLabel: (base: string) => string;
  /** The base whose zone grid this label names, if any. */
  zoneBaseOf: (label: string) => string | undefined;
  aliasesFor: (place: string) => string[];
  /** Resolves an everyday or misspelled name to the one sheet stop it means. */
  resolvePlace: (name: string) => string;
  exactFare: (from: string, to: string) => FareMatch | null;
  /** Finds the sheet fare for a route in either direction, through aliases. */
  findFare: (from: string, to: string) => FareMatch | null;
  /** Stops that have a fare to or from this place, in sheet order. */
  destinationsFrom: (place: string) => FareRow[];
};

export type FareMatch = { fare: FareRow; reversed: boolean };

export function buildCatalog(data: CatalogData): Catalog {
  const { fares, grid, rules } = data;
  // The price list carries the owner's pricing; every price worked out from here on uses it.
  setPricing(data.pricing ?? {}, data.pricingAt ?? "");
  const rulesByBase = new Map(rules.map(rule => [rule.base, rule]));
  const sheetCounts = new Map<string, number>();
  // Formula prices extend a base's sheet, so they count toward it; community routes don't.
  for (const row of fares) if (row.origin !== "community") sheetCounts.set(row.from_place, (sheetCounts.get(row.from_place) ?? 0) + 1);
  const bases = [...new Set([...sheetCounts.keys(), ...grid.map(cell => cell.base)])];
  const topPlaces = [...bases].sort((a, b) => (sheetCounts.get(b) ?? 0) - (sheetCounts.get(a) ?? 0));
  const placeSet = new Set(topPlaces);
  for (const row of fares) {
    placeSet.add(row.from_place);
    placeSet.add(row.to_place);
  }
  const places = [...placeSet];

  const gridsByBase = new Map<string, ZoneGrid>();
  for (const base of new Set(grid.map(cell => cell.base))) {
    gridsByBase.set(base, makeGrid(base, grid.filter(cell => cell.base === base)));
  }
  const gridFor = (base: string) => gridsByBase.get(base) ?? null;
  const zoneLabel = (base: string) => rulesByBase.get(base)?.grid_label || base + " zone fare";
  const zoneBaseOf = (label: string) => bases.find(base => gridFor(base) && zoneLabel(base) === label);

  const builtInAliases = new Map<string, string[]>(places.map(place => [place, []]));
  for (const [stops, names] of FARE_ALIAS_GROUPS) {
    for (const stop of stops) {
      if (builtInAliases.has(stop)) builtInAliases.set(stop, [...names, ...stops.filter(name => name !== stop)]);
    }
  }
  const aliasesFor = (place: string) => builtInAliases.get(place) ?? [];

  const resolvePlace = (name: string) => {
    const key = placeKey(name);
    if (!key || places.includes(name)) return name;
    const exact = places.filter(place => placeKey(place) === key);
    if (exact.length === 1 && exact[0]) return exact[0];
    if (exact.length > 1) return name;
    const matches = places.filter(place => aliasesFor(place).some(alias => placeKey(alias) === key));
    return matches.length === 1 && matches[0] ? matches[0] : name;
  };

  const routePlaceOptions = (name: string) => {
    const place = resolvePlace(name);
    const key = placeKey(place);
    if (!key) return [];
    const group = FARE_ALIAS_GROUPS.find(([stops]) => stops.includes(place));
    if (group) return [...new Set([place, ...group[0].filter(stop => builtInAliases.has(stop))])];
    if (builtInAliases.has(place)) return [place];
    const candidates = places.filter(stop => aliasesFor(stop).some(alias => placeKey(alias) === key));
    return candidates.length ? candidates : [place];
  };

  const exactFare = (from: string, to: string): FareMatch | null => {
    const forward = fares.find(row => row.from_place === from && row.to_place === to);
    if (forward) return { fare: forward, reversed: false };
    const reverse = fares.find(row => row.from_place === to && row.to_place === from);
    return reverse ? { fare: reverse, reversed: true } : null;
  };

  const findFare = (from: string, to: string) => {
    const direct = exactFare(resolvePlace(from), resolvePlace(to));
    if (direct) return direct;
    const matches = routePlaceOptions(from)
      .flatMap(start => routePlaceOptions(to).map(end => exactFare(start, end)))
      .filter((match): match is FareMatch => match != null);
    return matches.length === 1 && matches[0] ? matches[0] : null;
  };

  const destinationsFrom = (place: string) =>
    fares.filter(row => row.from_place === place || row.to_place === place);

  return { fares, topPlaces, places, rulesByBase, gridFor, zoneLabel, zoneBaseOf, aliasesFor, resolvePlace, exactFare, findFare, destinationsFrom };
}

function makeGrid(base: string, cells: GridCell[]): ZoneGrid {
  const sorted = [...cells].sort((a, b) => a.row_index - b.row_index || a.col_index - b.col_index);
  const rows: string[] = [];
  const cols: string[] = [];
  const prices = new Map<string, string>();
  for (const cell of sorted) {
    if (!rows.includes(cell.row_label)) rows.push(cell.row_label);
    if (!cols.includes(cell.col_label)) cols.push(cell.col_label);
    prices.set(cell.row_label + "|" + cell.col_label, cell.price);
  }
  return { base, rows, cols, price: (row, col) => prices.get(row + "|" + col) };
}
