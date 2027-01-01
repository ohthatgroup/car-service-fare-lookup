import { money } from "../../lib/money";
import { pricingNow, roundPrice, type AreaKey, type PricingConfig } from "../pricing";

/**
 * The formula the price sheets follow, first fitted to the Borough Park sheet prices against Google Maps miles and
 * 11 AM driving minutes (Nov 30, 2026); its rates are set in Settings > Pricing. It prices routes the sheets don't
 * list, tolls on top, rounded to the nearest $5 (or what Pricing says).
 */
export function formulaOf(pricing: PricingConfig = pricingNow()) {
  return {
    cityMiles: pricing.cityMiles,
    city: { perMile: pricing.cityPerMile, perMinute: pricing.cityPerMinute },
    outOfTown: { base: pricing.outBase, perMile: pricing.outPerMile },
  };
}

/** One way: the formula for the trip's miles and minutes, plus its tolls, rounded; or the area's, which has the tolls in it. */
export function formulaPrice(miles: number, minutes: number, tolls = 0, pricing: PricingConfig = pricingNow(), area?: AreaKey | null): number {
  if (area) return roundPrice(pricing.areas[area].base + pricing.areas[area].perMile * miles, pricing);
  const FORMULA = formulaOf(pricing);
  const fare = miles <= FORMULA.cityMiles
    ? FORMULA.city.perMile * miles + FORMULA.city.perMinute * minutes
    : FORMULA.outOfTown.base + FORMULA.outOfTown.perMile * miles;
  return roundPrice(fare + tolls, pricing);
}

export type FormulaPart = { label: string; amount: number };

const cents = (value: number) => Math.round(value * 100) / 100;
const figure = (value: number) => String(Math.round(value * 10) / 10);

/**
 * The same formula, part by part, as a rider reads it: miles and minutes (or the base and miles), tolls,
 * and the rounding to $5, so the parts add up to the one-way price. Returns null when the parts don't reach the price the sheet holds,
 * as when a saved price replaced it, so a breakdown never shows sums that don't add up.
 */
export function formulaParts(miles: number, minutes: number, tolls: number, oneWay: number, area?: AreaKey | null): { parts: FormulaPart[]; price: number } | null {
  const FORMULA = formulaOf();
  const price = formulaPrice(miles, minutes, tolls, undefined, area);
  if (price !== oneWay) return null;
  const rates = area ? pricingNow().areas[area] : null;
  const parts: FormulaPart[] = rates
    ? [
      { label: "Base, tolls included", amount: rates.base },
      { label: figure(miles) + " mi × $" + rates.perMile.toFixed(2), amount: cents(rates.perMile * miles) },
    ]
    : miles <= FORMULA.cityMiles
    ? [
      { label: figure(miles) + " mi × $" + FORMULA.city.perMile.toFixed(2), amount: cents(FORMULA.city.perMile * miles) },
      { label: figure(minutes) + " min × $" + FORMULA.city.perMinute.toFixed(2), amount: cents(FORMULA.city.perMinute * minutes) },
    ]
    : [
      { label: "Base", amount: FORMULA.outOfTown.base },
      { label: figure(miles) + " mi × $" + FORMULA.outOfTown.perMile.toFixed(2), amount: cents(FORMULA.outOfTown.perMile * miles) },
    ];
  if (tolls > 0 && !rates) parts.push({ label: "Tolls", amount: cents(tolls) });
  const rounding = cents(price - parts.reduce((sum, part) => sum + part.amount, 0));
  if (rounding !== 0) parts.push({ label: "Rounding", amount: rounding });
  return { parts, price };
}

/** A round trip on the formula: the one way times 1.5 (or what Pricing says), less what the area takes off, rounded. */
export function formulaRoundTrip(oneWay: number, pricing: PricingConfig = pricingNow(), area?: AreaKey | null): number {
  return roundPrice(Math.max(0, oneWay * pricing.roundTrip - (area ? pricing.areas[area].returnLess : 0)), pricing);
}

/** What a breakdown calls the round trip's line. */
export function roundTripLabel(area?: AreaKey | null): string {
  const { roundTrip, areas } = pricingNow();
  const less = area ? areas[area].returnLess : 0;
  return "Round trip × " + String(roundTrip) + (less > 0 ? ", less " + money(less) : "");
}

/** The one way a round trip came from, for a saved round-trip price with no one way of its own. */
export function formulaOneWay(roundTrip: number, pricing: PricingConfig = pricingNow()): number {
  return roundPrice(roundTrip / pricing.roundTrip, pricing);
}
