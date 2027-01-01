import { formulaParts, formulaRoundTrip, roundTripLabel } from "../fares";
import type { FareLine, PublicFare } from "./publicFare";

/**
 * A calculated price as rows a rider can add up: the formula's parts to the one way, then the round trip
 * at 1.5 times. Null when the fare isn't the formula's, or when the parts don't reach the price it carries.
 */
export function formulaRows(basis: PublicFare["basis"], round: boolean): FareLine[] | null {
  if (basis?.source !== "formula" || basis.miles == null || basis.minutes == null || basis.oneWay == null) return null;
  const formula = formulaParts(basis.miles, basis.minutes, basis.tolls ?? 0, basis.oneWay, basis.area);
  if (!formula) return null;
  const rows: FareLine[] = [...formula.parts, { label: "One way", amount: formula.price }];
  if (!round) return basis.price == null || basis.price === formula.price ? rows : null;
  const roundTrip = formulaRoundTrip(formula.price, undefined, basis.area);
  if (basis.price != null && basis.price !== roundTrip) return null;
  return [...rows, { label: roundTripLabel(basis.area), amount: roundTrip }];
}
