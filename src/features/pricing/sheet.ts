import { money, plainPrice, printedMoney } from "../../lib/money";
import type { BaseRule, FareMatch } from "../fares";
import { lateNightHours, pricingNow } from "./config";

export type TripType = "oneway" | "round";
export type Wait = { amount: string; unit: "hour" | "once"; hours: number };
export type Addon = { name: string; amount: string };
/** Stops on the way: a price per stop, blank until set, times how many. */
export type Stops = { amount: string; count: number };
/** Which price a custom price replaces: the sheet's one way or round trip, a zone fare, or the owner's rate for either trip. */
export type PriceKey = TripType | "zone" | "rate-oneway" | "rate-round";
export type CustomPrice = { trip: PriceKey; price: number };

/** Late night: the pickup hour (New York time) of a trip between 11 PM and 7 AM, or null for a daytime trip. */
export type Extras = { wait: Wait; addons: Addon[]; stops: Stops; tolls: string; lateNight: number | null };
export const NO_EXTRAS: Extras = { wait: { amount: "", unit: "hour", hours: 1 }, addons: [], stops: { amount: "", count: 1 }, tolls: "", lateNight: null };

/**
 * The night rule: prices are for 7 AM to 11 PM; from 11 PM a percent is added by the pickup hour, set in
 * Settings > Pricing (the price sheet's: 10% for every hour up to 40% from 2 AM to 4 AM, then 10% less back to 7 AM).
 */
export function lateNightPercent(hour: number | null | undefined): number {
  return lateNightHours().find(entry => entry.hour === hour)?.percent ?? 0;
}

export type SheetSelection = {
  match: FareMatch;
  trip: TripType;
  minivan: boolean;
  airport: boolean;
  customPrice: CustomPrice | null;
  extras: Extras;
  /** The mini van line's name, where the driver set their own. */
  minivanLabel?: string | null;
  /** The mini van addition typed for this quote, in place of the price band's. */
  minivanAmount?: number | null;
};

export type QuoteLine = { label: string; amount: number };
/** The larger-vehicle option, as quotes, links and the breakdown name it. */
export const MINIVAN = "Minivan / SUV (8 passenger)";
/** A priced quote, or a printed price that can't be added to (a range such as "$20-$24"). */
export type SheetQuote =
  | { complex: false; total: number; lines: QuoteLine[] }
  | { complex: true; total: null; lines: []; printed: string };

export type SheetOptions = { hasRT: boolean; minivan: boolean; airport: boolean; any: boolean };

export function miniVanAddition(oneWay: number | null, rule: BaseRule | undefined, trip: TripType): number | null {
  // The owner's bands from Settings > Pricing, else the price sheet's.
  const brackets = pricingNow().minivan ?? rule?.minivan_brackets;
  if (oneWay == null || !brackets) return null;
  for (const bracket of brackets) {
    if (oneWay <= bracket[0]) return trip === "round" && bracket.length > 2 ? (bracket[2] ?? null) : bracket[1];
  }
  return null;
}

export function airportFee(rule: BaseRule | undefined): number | null {
  return rule?.airport_pickup_fee != null ? Number(rule.airport_pickup_fee) : null;
}

/** Which trip options this sheet fare offers. The airport fee applies to airport fares picked up at the airport. */
export function sheetOptions(match: FareMatch, rule: BaseRule | undefined, trip: TripType): SheetOptions {
  const { fare, reversed } = match;
  const oneWay = plainPrice(fare.price);
  const hasRT = !!fare.round_trip;
  const minivan = oneWay != null && miniVanAddition(oneWay, rule, trip) != null;
  const airport = airportFee(rule) != null && fare.category === "Airports" && reversed;
  return { hasRT, minivan, airport, any: hasRT || minivan || airport };
}

export function extrasLines(extras: Extras): QuoteLine[] {
  const lines: QuoteLine[] = [];
  const waitAmount = parseFloat(extras.wait.amount);
  if (waitAmount > 0) {
    if (extras.wait.unit === "once") lines.push({ label: "Wait", amount: waitAmount });
    else {
      const hours = Math.max(1, Number(extras.wait.hours) || 1);
      lines.push({ label: "Wait (" + hours + " hr × " + money(waitAmount) + "/hr)", amount: waitAmount * hours });
    }
  }
  const tollAmount = parseFloat(extras.tolls);
  if (tollAmount > 0) lines.push({ label: "Tolls", amount: tollAmount });
  const stopAmount = parseFloat(extras.stops.amount);
  const stopCount = Math.max(0, Math.floor(Number(extras.stops.count) || 0));
  if (stopAmount > 0 && stopCount > 0) {
    lines.push({ label: "Stops (" + stopCount + " × " + money(stopAmount) + ")", amount: Math.round(stopAmount * stopCount * 100) / 100 });
  }
  for (const addon of extras.addons) {
    const amount = parseFloat(addon.amount);
    const name = addon.name.trim();
    if (name && amount > 0) lines.push({ label: name, amount });
  }
  return lines;
}

function withExtras(total: number, lines: QuoteLine[], extras: Extras): SheetQuote & { complex: false } {
  // Late night is a share of the trip's price, before waiting and other charges.
  const percent = lateNightPercent(extras.lateNight);
  if (percent > 0) {
    const amount = Math.round(total * percent) / 100;
    lines.push({ label: "Late night (+" + percent + "%)", amount });
    total += amount;
  }
  for (const line of extrasLines(extras)) {
    lines.push(line);
    total += line.amount;
  }
  return { complex: false, total, lines };
}

/** The sheet quote for a route: list or custom base price, trip options, waiting and extras. */
export function sheetQuote(selection: SheetSelection, rule: BaseRule | undefined): SheetQuote {
  const { match, trip, customPrice, extras } = selection;
  const { fare } = match;
  const options = sheetOptions(match, rule, trip);
  const airport = selection.airport && options.airport;
  const minivan = selection.minivan && options.minivan;
  const oneWay = plainPrice(fare.price);
  const roundTrip = fare.round_trip ? plainPrice(fare.round_trip) : null;
  const custom = customPrice && customPrice.trip === trip && customPrice.price > 0 ? customPrice.price : null;
  const round = trip === "round" && !!fare.round_trip;

  if (round && roundTrip == null && custom == null) {
    return { complex: true, total: null, lines: [], printed: printedMoney(fare.round_trip ?? "") };
  }
  if (!round && oneWay == null && custom == null) {
    return { complex: true, total: null, lines: [], printed: printedMoney(fare.price) };
  }
  const list = round ? roundTrip : oneWay;
  const base = custom ?? (list as number);
  const lines: QuoteLine[] = [];
  if (custom != null && list != null) lines.push({ label: "List price", amount: list });
  lines.push({ label: "Base fare", amount: base });
  let total = base;
  if (airport) {
    const fee = airportFee(rule) ?? 0;
    lines.push({ label: "Airport pickup", amount: fee });
    total += fee;
  }
  if (minivan) {
    // Round trips size the mini van addition from the printed one-way price; one way from the price quoted.
    const add = selection.minivanAmount ?? miniVanAddition(round ? oneWay : base, rule, trip);
    if (add != null) {
      lines.push({ label: selection.minivanLabel?.trim() || MINIVAN, amount: add });
      total += add;
    }
  }
  return withExtras(total, lines, extras);
}

/** A Flatbush-style zone grid price, with a custom price and extras when set. */
export function zoneQuote(printed: string, customPrice: CustomPrice | null, extras: Extras): SheetQuote {
  const list = plainPrice(printed);
  const custom = customPrice && customPrice.trip === "zone" && customPrice.price > 0 ? customPrice.price : null;
  const base = custom ?? list;
  if (base == null) return { complex: true, total: null, lines: [], printed };
  const lines: QuoteLine[] = [];
  if (custom != null && list != null) lines.push({ label: "List price", amount: list });
  lines.push({ label: "Zone fare", amount: base });
  return withExtras(base, lines, extras);
}

/** The owner's own rate as a quote: their price for the trip if they set one, then waiting and extra charges. */
/**
 * The mini van addition on your rate, sized the way the route's sheet or calculated price sizes it: one way from the
 * price quoted, a round trip from the route's printed one-way price.
 */
export type RateMinivan = { rule: BaseRule | undefined; oneWay: number | null; label?: string | null; amount?: number | null };

export function rateQuote(rate: number, customPrice: CustomPrice | null, key: PriceKey, extras: Extras, minivan?: RateMinivan | null): SheetQuote & { complex: false } {
  const custom = customPrice && customPrice.trip === key && customPrice.price > 0 ? customPrice.price : null;
  const base = custom ?? rate;
  const lines: QuoteLine[] = [];
  if (custom != null) lines.push({ label: "List price", amount: rate });
  lines.push({ label: "Base fare", amount: base });
  let total = base;
  if (minivan) {
    const add = minivan.amount ?? (key === "rate-round" ? miniVanAddition(minivan.oneWay, minivan.rule, "round") : miniVanAddition(base, minivan.rule, "oneway"));
    if (add != null) {
      lines.push({ label: minivan.label?.trim() || MINIVAN, amount: add });
      total += add;
    }
  }
  return withExtras(total, lines, extras);
}

/** Hours of waiting the quote charges for by the hour; a flat waiting charge carries no hours. */
export function waitHoursOf(extras: Extras): number {
  if (extras.wait.unit !== "hour" || !(parseFloat(extras.wait.amount) > 0)) return 0;
  return Math.max(1, Number(extras.wait.hours) || 1);
}

export function quoteAmount(quote: SheetQuote): string {
  return quote.complex ? quote.printed : money(quote.total);
}
