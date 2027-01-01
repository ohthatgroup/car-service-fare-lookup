import { formulaRoundTrip } from "./formula";
import { roundPrice, type PricingConfig } from "../pricing";
import type { FareMatch } from "./catalog";
import type { FareRow } from "./types";

/** What was typed over a calculated price's parts, for one quote. Anything left out is the drive's or Pricing's own. */
export type PartEdits = { base?: number; miles?: number; perMile?: number; minutes?: number; perMinute?: number; tolls?: number };

/**
 * A calculated price in the parts it's made of: a base and the miles, or in the city the miles and the minutes, then
 * tolls. `trip` is what they come to for this trip (one way, or the round trip), and `rounding` what gets it there.
 */
export type PriceParts = {
  city: boolean;
  base: number; miles: number; perMile: number; minutes: number; perMinute: number; tolls: number;
  milesAmount: number; minutesAmount: number;
  /** Priced by a Borough Park area: a base and the miles, with the tolls in them, so they aren't added. */
  tollsIncluded: boolean;
  /** On a round trip, what the way back adds before rounding. */
  back: number;
  oneWay: number; trip: number; rounding: number;
};

const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * The parts for a drive, with anything typed over them. Which formula it takes, the city's or the longer trips',
 * goes by the drive's own miles, so the lines don't change under a number being typed.
 */
export function priceParts(fare: Pick<FareRow, "miles" | "minutes" | "tolls" | "area">, edits: PartEdits, round: boolean, pricing: PricingConfig): PriceParts {
  const area = fare.area ?? null;
  const rates = area ? pricing.areas[area] : null;
  const city = !rates && (fare.miles ?? 0) <= pricing.cityMiles;
  const miles = edits.miles ?? fare.miles ?? 0;
  const minutes = edits.minutes ?? fare.minutes ?? 0;
  const tolls = rates ? 0 : edits.tolls ?? fare.tolls ?? 0;
  const base = city ? 0 : edits.base ?? rates?.base ?? pricing.outBase;
  const perMile = edits.perMile ?? rates?.perMile ?? (city ? pricing.cityPerMile : pricing.outPerMile);
  const perMinute = city ? edits.perMinute ?? pricing.cityPerMinute : 0;
  const whole = base + perMile * miles + perMinute * minutes + tolls;
  const oneWay = roundPrice(whole, pricing);
  const trip = round ? formulaRoundTrip(oneWay, pricing, area) : oneWay;
  const milesAmount = cents(perMile * miles);
  const minutesAmount = cents(perMinute * minutes);
  const sum = cents(base + milesAmount + minutesAmount + tolls);
  const back = round ? cents(sum * (pricing.roundTrip - 1) - (rates?.returnLess ?? 0)) : 0;
  return { city, base, miles, perMile, minutes, perMinute, tolls, milesAmount, minutesAmount, tollsIncluded: rates != null, back, oneWay, trip, rounding: cents(trip - sum - back) };
}

/**
 * The calculated price those parts come to, in the shape quotes price routes, with the typed miles, minutes and tolls
 * on it so what the trip costs follows them. `both` says the tolls are the trip's and the drive back's together.
 */
export function withParts(match: FareMatch, parts: PriceParts, both: boolean, pricing: PricingConfig): FareMatch {
  const { fare } = match;
  return {
    ...match,
    fare: {
      ...fare, miles: parts.miles, minutes: parts.minutes,
      // An area's price has the tolls in it; the trip still costs the driver its own.
      ...(parts.tollsIncluded ? {} : { tolls: parts.tolls }),
      ...(!parts.tollsIncluded && fare.tolls_out != null ? { tolls_out: parts.tolls, tolls_back: both ? 0 : fare.tolls_back ?? 0 } : {}),
      price: "$" + parts.oneWay.toFixed(2), round_trip: "$" + formulaRoundTrip(parts.oneWay, pricing, fare.area).toFixed(2),
    },
  };
}
