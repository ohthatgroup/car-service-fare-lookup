import { useSyncExternalStore } from "react";
import { z } from "zod";

/** The areas a Borough Park trip is priced by, as its price sheet groups them. */
export const AREAS = ["brooklyn", "queens", "manhattan", "newJersey"] as const;
export const AreaKey = z.enum(AREAS);
export type AreaKey = z.infer<typeof AreaKey>;
export const AREA_LABEL: Record<AreaKey, string> = { brooklyn: "Brooklyn", queens: "Queens, Long Island", manhattan: "Manhattan, north", newJersey: "New Jersey, upstate" };

/** An area's one way is the base and the miles, tolls included; a return is the round trip's times, less this. */
export type AreaRates = { base: number; perMile: number; returnLess: number };
const DEFAULT_AREAS: Record<AreaKey, AreaRates> = {
  brooklyn: { base: 25, perMile: 2.5, returnLess: 0 }, queens: { base: 50, perMile: 2, returnLess: 0 },
  manhattan: { base: 45, perMile: 3.5, returnLess: 10 }, newJersey: { base: 85, perMile: 2.25, returnLess: 20 },
};
const areaRates = (area: AreaKey) => {
  const { base, perMile, returnLess } = DEFAULT_AREAS[area];
  return z.object({ base: z.number().nonnegative().catch(base), perMile: z.number().nonnegative().catch(perMile), returnLess: z.number().nonnegative().catch(returnLess) }).catch(DEFAULT_AREAS[area]);
};

/**
 * The owner's pricing, kept in fl2_pricing (one row everyone reads, only the owner writes) and set in
 * Settings > Pricing. Anything left out takes the value the app had built in, so a blank row prices as before.
 */
export const PricingConfig = z.object({
  /** Trips up to this many miles are priced by the mile and the minute; longer ones by a base and the mile. */
  cityMiles: z.number().positive().catch(15),
  cityPerMile: z.number().nonnegative().catch(4.63),
  cityPerMinute: z.number().nonnegative().catch(0.42),
  outBase: z.number().nonnegative().catch(59.14),
  outPerMile: z.number().nonnegative().catch(2.35),
  /** Borough Park trips, by where the other end is; fitted to the Borough Park sheet of Jan 1, 2027. */
  areas: z.object({
    brooklyn: areaRates("brooklyn"), queens: areaRates("queens"), manhattan: areaRates("manhattan"), newJersey: areaRates("newJersey"),
  }).catch(DEFAULT_AREAS),
  /** Formula prices round to the nearest this many dollars. */
  roundTo: z.number().positive().catch(5),
  /** A round trip is the one way times this, rounded the same way. */
  roundTrip: z.number().positive().catch(1.5),
  /** Late night percent by pickup hour, 11 PM through 6 AM. */
  lateNight: z.array(z.number().min(0).max(200)).length(8).catch([10, 20, 30, 40, 40, 30, 20, 10]),
  /** Mini van addition by price band: up to [price], add [one way] or [round trip]. None set: the price sheet's own. */
  minivan: z.array(z.tuple([z.number(), z.number(), z.number()])).nullable().catch(null),
  /** Filled in when Waiting or Extra stops opens on a quote. */
  waitPerHour: z.number().nonnegative().nullable().catch(null),
  stopPrice: z.number().nonnegative().nullable().catch(null),
  /** Charges offered in Other charge, one tap each. */
  presets: z.array(z.object({ name: z.string().min(1).max(40), amount: z.number().positive() })).max(12).catch([]),
  /** Tolls Google prices for: with E-ZPass or without. */
  tollPass: z.enum(["ezpass", "none"]).catch("ezpass"),
  /** The drive out to the pickup and back from the drop-off, when either is away from your base: dollars a mile. */
  drivePerMile: z.number().nonnegative().nullable().catch(null),
  /** A shared fare offers its rider Get your own quote. */
  quoteButton: z.boolean().catch(true),
  /** Where About's Message row goes: a WhatsApp, text or web link; the built-in one when unset. */
  contactLink: z.string().url().max(200).nullable().catch(null),
  /** The line under a shared fare's title in a link preview. */
  previewText: z.string().min(1).max(120).catch("Car service fare — tap to open the live quote."),
});
export type PricingConfig = z.infer<typeof PricingConfig>;

export const DEFAULT_PRICING: PricingConfig = PricingConfig.parse({});

let current: PricingConfig = DEFAULT_PRICING;
let currentAt = "";
const listeners = new Set<() => void>();

/** The pricing the app prices with now: the owner's, once the price list has loaded, else the built-in one. */
export const pricingNow = (): PricingConfig => current;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The pricing now, for a screen: it shows again whenever the pricing changes, as after a save in Settings. */
export function usePricing(): PricingConfig {
  return useSyncExternalStore(subscribe, pricingNow, pricingNow);
}

/**
 * Reads the stored row (unknown keys dropped, bad values back to the built-in ones) and prices with it from now on.
 * `savedAt` is when that pricing was saved: an older copy (a price list cached before a save) never replaces a newer one.
 */
export function setPricing(stored: unknown, savedAt = ""): PricingConfig {
  if (currentAt && savedAt < currentAt) return current;
  const next = PricingConfig.parse(stored && typeof stored === "object" ? stored : {});
  currentAt = savedAt;
  if (JSON.stringify(next) !== JSON.stringify(current)) {
    current = next;
    listeners.forEach(listener => listener());
  }
  return current;
}

/** Back to the built-in pricing, for tests. */
export function resetPricing(): void {
  current = DEFAULT_PRICING;
  currentAt = "";
  listeners.forEach(listener => listener());
}

/** Rounds a price the way formula prices round. */
export const roundPrice = (value: number, pricing = pricingNow()) => Math.round(value / pricing.roundTo) * pricing.roundTo;

/** The late-night hours a quote offers, with this pricing's percent for each. */
const LATE_HOURS = [
  { hour: 23, label: "11 PM" }, { hour: 0, label: "12 AM" }, { hour: 1, label: "1 AM" }, { hour: 2, label: "2 AM" },
  { hour: 3, label: "3 AM" }, { hour: 4, label: "4 AM" }, { hour: 5, label: "5 AM" }, { hour: 6, label: "6 AM" },
] as const;
export function lateNightHours(pricing = pricingNow()): { hour: number; label: string; percent: number }[] {
  return LATE_HOURS.map((entry, index) => ({ ...entry, percent: pricing.lateNight[index] ?? 0 }));
}
