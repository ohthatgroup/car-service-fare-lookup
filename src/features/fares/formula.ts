/**
 * The formula the price sheets follow, fitted to the Borough Park sheet prices against Google Maps miles and
 * 11 AM driving minutes (Nov 30, 2026). It prices routes the sheets don't list, tolls on top, rounded to $5.
 */
export const FORMULA = {
  /** Trips up to this many miles are priced by the mile and the minute; longer ones by a base and the mile. */
  cityMiles: 15,
  city: { perMile: 4.63, perMinute: 0.42 },
  outOfTown: { base: 59.14, perMile: 2.35 },
} as const;

/** One way: the formula for the trip's miles and minutes, plus its tolls, to the nearest $5. */
export function formulaPrice(miles: number, minutes: number, tolls = 0): number {
  const fare = miles <= FORMULA.cityMiles
    ? FORMULA.city.perMile * miles + FORMULA.city.perMinute * minutes
    : FORMULA.outOfTown.base + FORMULA.outOfTown.perMile * miles;
  return Math.round((fare + tolls) / 5) * 5;
}
