import { placeKey, type Catalog } from "../fares";
import { prefillFromJobs, rentalOn, todayNY, useLedger, type Ledger, type RateInputs } from "../ledger";
import { calcFare, calcRates, round2, type CalcResult } from "../pricing";

/** What the driver typed for this route; any field left out falls back to the last job on the route. */
export type RateDraft = Partial<RateInputs> & { waitHours?: number; tolls?: number; parking?: number; returnTolls?: number; pricing?: "trip" | "hourly"; passengerPerHr?: number };

/**
 * A route's Google Maps miles and minutes (stored with the price list) as the rate's starting point: doubled on a
 * round trip, and the same road the other way for the drive back empty. Its tolls are stored out and back, as the
 * price list's formula counts them, so they come in once, whole: never doubled, and not again on the drive back.
 */
export function mapsDraft(listed: { miles?: number | null; minutes?: number | null; tolls?: number | null }, round: boolean, hub: boolean): RateDraft | null {
  if (listed.miles == null || listed.minutes == null) return null;
  const tolls = listed.tolls ?? 0;
  const hours = listed.minutes / 60;
  if (round) return { miles: listed.miles * 2, hours: hours * 2, tolls };
  if (hub) return { miles: listed.miles, hours, tolls };
  return { miles: listed.miles, hours, tolls, returnMiles: listed.miles, returnHours: hours };
}

export type OwnRate =
  | { status: "hidden" }
  | { status: "loading" }
  | { status: "needsInputs"; endsAtHub: boolean; rates: ReturnType<typeof calcRates> }
  | {
      status: "ready";
      result: CalcResult;
      /** Take-home if the sheet price is charged instead, from the same miles, time and costs. */
      sheetTakeHome: number | null;
      /** The trip at any price: gas, car recovery, time, take-home and per hour, from the same miles and time plus any waiting charged by the hour. */
      at: (fare: number) => CalcResult;
      endsAtHub: boolean;
      inputs: RateDraft;
      /** Where miles and time came from: a past job's date, or typed in. */
      from: { kind: "job"; date: string } | { kind: "maps" } | { kind: "typed" };
    };

/** The trip ends somewhere the driver works from (a fare-sheet place or one of their zones): no empty drive back. */
export function endsAtHub(catalog: Catalog, settings: Ledger["settings"], to: string): boolean {
  const zones = settings.operatingZones ?? [];
  const includesSheet = settings.allFareSheetZones ?? !Array.isArray(settings.operatingZones);
  const destination = placeKey(catalog.resolvePlace(to));
  if (!destination) return false;
  return (includesSheet && catalog.places.some(place => placeKey(place) === destination))
    || zones.some(zone => placeKey(catalog.resolvePlace(zone)) === destination);
}

/**
 * The owner's own price for a route, beside the sheet price. Round trips count both ways with the
 * passenger and no empty drive back. Hidden for everyone but the owner.
 */
export function useOwnRate({ catalog, from, to, round, sheetTotal, draft, waitHours = 0 }: {
  catalog: Catalog; from: string; to: string; round: boolean; sheetTotal: number | null; draft: RateDraft | null;
  /** Waiting the quote charges for by the hour, counted as time worked. */
  waitHours?: number;
}): OwnRate {
  const ledger = useLedger();
  if (ledger.userId == null) return { status: "hidden" };
  if (!ledger.data) return { status: "loading" };
  const { settings, rentals, jobs, drives } = ledger.data;
  const rental = rentalOn(rentals, todayNY());
  const hub = round || endsAtHub(catalog, settings, to);
  const keyOf = (name: string | null) => placeKey(catalog.resolvePlace(name ?? ""));
  const past = prefillFromJobs({ from, to }, jobs, drives, keyOf, endsAtHub(catalog, settings, to));
  const pastInputs: RateDraft | null = past
    ? round
      ? { miles: past.miles * 2, hours: past.hours * 2 }
      : { miles: past.miles, hours: past.hours, returnMiles: past.returnMiles, returnHours: past.returnHours }
    : null;
  // With no past job on the route, the route's Google Maps miles and minutes (stored with the price list) fill in;
  // the drive back empty is the same road the other way.
  const listed = past ? null : catalog.findFare(from, to)?.fare;
  const maps = listed ? mapsDraft(listed, round, hub) : null;
  const inputs: RateDraft = { ...(pastInputs ?? maps), ...draft };
  const rates = calcRates(settings, rental);
  // By the hour, as the old calculator's Hourly mode: job time at the hourly rate (gas for the usual miles an hour included).
  const hourly = inputs.pricing === "hourly";
  if (!((inputs.hours ?? 0) > 0) || (hourly ? rates.hourlyFee == null : !((inputs.miles ?? 0) > 0))) {
    return { status: "needsInputs", endsAtHub: hub, rates };
  }
  const trip = {
    pricing: hourly ? ("hourly" as const) : ("trip" as const),
    miles: inputs.miles, hours: inputs.hours, waitHours: inputs.waitHours, tolls: inputs.tolls, parking: inputs.parking,
    returnMiles: inputs.returnMiles, returnHours: inputs.returnHours, returnTolls: inputs.returnTolls,
    passengerPerHr: inputs.passengerPerHr,
  };
  const result = calcFare(trip, settings, rental, hub);
  const waited = { ...trip, waitHours: (Number(trip.waitHours) || 0) + waitHours };
  // Counted by the day, the car is paid whatever the trip, so a trip's take-home leaves it out.
  const byDay = settings.carRecovery === "day";
  const at = (fare: number) => {
    const trip = calcFare({ ...waited, adjustedFare: fare }, settings, rental, hub);
    if (!byDay) return trip;
    const takeHome = round2(trip.takeHome + trip.recovery);
    return { ...trip, recovery: 0, expenses: round2(trip.expenses - trip.recovery), takeHome,
      effectivePerHour: trip.totalHours > 0 ? round2(takeHome / trip.totalHours) : null };
  };
  const sheetTakeHome = sheetTotal == null ? null : at(sheetTotal).takeHome;
  const typed = draft && (draft.miles != null || draft.hours != null);
  return {
    status: "ready",
    result,
    sheetTakeHome,
    at,
    endsAtHub: hub,
    inputs,
    from: typed ? { kind: "typed" } : past ? { kind: "job", date: past.jobDate } : maps ? { kind: "maps" } : { kind: "typed" },
  };
}

/** "23.4 mi · 1 hr 30 min": the miles and time your rate uses, for its row. */
export function milesAndTime(inputs: RateDraft): string | undefined {
  if (!((inputs.miles ?? 0) > 0) || !((inputs.hours ?? 0) > 0)) return undefined;
  const minutes = Math.round((inputs.hours ?? 0) * 60);
  const time = minutes >= 60 ? Math.floor(minutes / 60) + " hr" + (minutes % 60 ? " " + (minutes % 60) + " min" : "") : minutes + " min";
  return Math.round((inputs.miles ?? 0) * 10) / 10 + " mi · " + time;
}
