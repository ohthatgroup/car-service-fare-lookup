import { plainPrice } from "../../lib/money";
import type { Catalog } from "../fares";

/** A job made while matching a drive, kept on the phone until the match is saved. */
export type JobDraft = {
  id: string; pickup: string; destination: string; fare: number; paid: boolean; /** The fare was typed, not taken from the price list. */ typed: boolean;
  /** Who the ride was for, as saved: see savedCustomer. */ customer?: string | null;
};

/** The price list's stop for a place Aximote named, when it is one. A town alone, like "New York", isn't. */
export function stopFor(catalog: Catalog, name: string | null | undefined): string {
  const typed = name?.trim();
  if (!typed) return "";
  const place = catalog.resolvePlace(typed);
  return catalog.places.includes(place) ? place : "";
}

/** The price list's one-way fare between two stops, when it lists a single price for them. */
export function listedFare(catalog: Catalog, from: string, to: string): number | null {
  if (!from || !to) return null;
  const match = catalog.findFare(from, to);
  return match ? plainPrice(match.fare.price) : null;
}
