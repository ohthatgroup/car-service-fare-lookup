import { money, plainPrice, printedMoney } from "../../lib/money";
import type { BaseRule, FareMatch } from "../fares";

export type TripType = "oneway" | "round";
export type Wait = { amount: string; unit: "hour" | "once"; hours: number };
export type Addon = { name: string; amount: string };
/** Which price a custom price replaces: the sheet's one way or round trip, a zone fare, or the owner's rate for either trip. */
export type PriceKey = TripType | "zone" | "rate-oneway" | "rate-round";
export type CustomPrice = { trip: PriceKey; price: number };

export type Extras = { wait: Wait; addons: Addon[] };
export const NO_EXTRAS: Extras = { wait: { amount: "", unit: "hour", hours: 1 }, addons: [] };

export type SheetSelection = {
  match: FareMatch;
  trip: TripType;
  minivan: boolean;
  airport: boolean;
  customPrice: CustomPrice | null;
  extras: Extras;
};

export type QuoteLine = { label: string; amount: number };
/** A line of the breakdown the driver reads; `change` is a signed difference, shown with + or −. */
export type DriverLine = QuoteLine & { change?: boolean };
/** A priced quote, or a printed price that can't be added to (a range such as "$20-$24"). */
export type SheetQuote =
  | { complex: false; total: number; lines: QuoteLine[] }
  | { complex: true; total: null; lines: []; printed: string };

export type SheetOptions = { hasRT: boolean; minivan: boolean; airport: boolean; any: boolean };

export function miniVanAddition(oneWay: number | null, rule: BaseRule | undefined, trip: TripType): number | null {
  if (oneWay == null || !rule?.minivan_brackets) return null;
  for (const bracket of rule.minivan_brackets) {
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
  for (const addon of extras.addons) {
    const amount = parseFloat(addon.amount);
    const name = addon.name.trim();
    if (name && amount > 0) lines.push({ label: name, amount });
  }
  return lines;
}

function withExtras(total: number, lines: QuoteLine[], extras: Extras): SheetQuote & { complex: false } {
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
    const add = miniVanAddition(round ? oneWay : base, rule, trip);
    if (add != null) {
      lines.push({ label: "Mini van", amount: add });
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
export function rateQuote(rate: number, customPrice: CustomPrice | null, key: PriceKey, extras: Extras): SheetQuote & { complex: false } {
  const custom = customPrice && customPrice.trip === key && customPrice.price > 0 ? customPrice.price : null;
  const base = custom ?? rate;
  const lines: QuoteLine[] = [];
  if (custom != null) lines.push({ label: "List price", amount: rate });
  lines.push({ label: "Base fare", amount: base });
  return withExtras(base, lines, extras);
}

/**
 * The breakdown the driver reads. A changed price shows as the price it replaced and the change, so the lines
 * add up to the total; everything else as quoted. Links show the quote's own lines without the replaced price.
 */
export function driverLines(lines: QuoteLine[], replaced: string): DriverLine[] {
  const out: DriverLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as QuoteLine;
    const next = lines[i + 1];
    if (line.label === "List price" && next) {
      out.push({ label: replaced, amount: line.amount }, { label: "Adjusted", amount: Math.round((next.amount - line.amount) * 100) / 100, change: true });
      i++;
    } else if (line.label !== "List price") out.push(line);
  }
  return out;
}

export function quoteAmount(quote: SheetQuote): string {
  return quote.complex ? quote.printed : money(quote.total);
}
