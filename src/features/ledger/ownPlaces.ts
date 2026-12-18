import type { CalcSettings } from "./types";

/** One of the driver's own places (home, a base): never a customer's stop. */
export type OwnPlace = NonNullable<CalcSettings["ownPlaces"]>[number];

const WORDS: Record<string, string> = {
  street: "st", avenue: "ave", road: "rd", boulevard: "blvd", place: "pl", drive: "dr", lane: "ln", court: "ct",
  parkway: "pkwy", terrace: "ter", highway: "hwy", north: "n", south: "s", east: "e", west: "w",
};

/** The street line of an address, as one key: "1300 50th Street, Brooklyn" and "1300 50th St" read the same. */
export function streetKey(address: string | null | undefined): string {
  const line = (address ?? "").split(",")[0] ?? "";
  return line.toLowerCase().replace(/[.#]/g, " ").split(/\s+/).filter(Boolean).map(word => WORDS[word] ?? word).join(" ");
}

/** The own place an address is, by its street line and house number; null when it's none of them. */
export function ownPlaceAt(places: readonly OwnPlace[] | undefined, address: string | null | undefined): OwnPlace | null {
  const key = streetKey(address);
  // A bare town ("Monsey, NY") has no house number and could be anyone's stop.
  if (!key || !/\d/.test(key)) return null;
  return places?.find(place => streetKey(place.address) === key) ?? null;
}

/** Where new rides and delivery runs start and end: the place marked for it, else the first one. */
export function startPlace(places: readonly OwnPlace[] | undefined): OwnPlace | null {
  return places?.find(place => place.start) ?? places?.[0] ?? null;
}
