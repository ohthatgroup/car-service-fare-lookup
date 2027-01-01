import { placeKey, type Catalog, type Drive } from "../fares";
import { prefillFromJobs, rentalOn, todayNY, useLedger, type Ledger, type RateInputs } from "../ledger";
import { calcFare, calcRates, round2, type CalcResult } from "../pricing";

/** What the driver typed for this route; any field left out falls back to the last job on the route. */
export type RateDraft = Partial<RateInputs> & { waitHours?: number; tolls?: number; parking?: number; returnTolls?: number; pricing?: "trip" | "hourly"; passengerPerHr?: number };

/**
 * A route's Google Maps miles and minutes (stored with the price list) as the rate's starting point: doubled on a
 * round trip, and the same road the other way for the drive back empty. Its tolls are stored out and back, as the
 * price list's formula counts them. Where Google gave them apart, the trip's own tolls go with the passenger and the
 * drive back's with the drive back (none when the trip ends at a base; both with the passenger on a round trip).
 * Without the split they come in once, whole: never doubled, and not again on the drive back.
 */
export function mapsDraft(listed: { miles?: number | null; minutes?: number | null; tolls?: number | null; tolls_out?: number | null; tolls_back?: number | null }, round: boolean, hub: boolean): RateDraft | null {
  if (listed.miles == null || listed.minutes == null) return null;
  const hours = listed.minutes / 60;
  const split = listed.tolls_out != null;
  const out = split ? listed.tolls_out ?? 0 : listed.tolls ?? 0;
  const back = split ? listed.tolls_back ?? 0 : 0;
  if (round) return { miles: listed.miles * 2, hours: hours * 2, tolls: round2(out + back) };
  if (hub) return { miles: listed.miles, hours, tolls: out };
  return { miles: listed.miles, hours, tolls: out, returnMiles: listed.miles, returnHours: hours, ...(back > 0 ? { returnTolls: back } : {}) };
}

/** The empty drives of a quote whose bases are set: out to the pickup, and home from where the trip ends. */
export type EmptyDrives = { start: Drive | null; end: Drive | null };

type Empty = Pick<RateDraft, "returnMiles" | "returnHours" | "returnTolls">;

/**
 * A trip with its bases' drives counted as empty driving. An end base stands in place of the usual drive back, also
 * where the trip ends at a place the driver works from. With no base the trip is as it was.
 */
export function withEmptyDrives<T extends Empty>(trip: T, hub: boolean, drives: EmptyDrives): { trip: T; hub: boolean } {
  const legs = [drives.start, drives.end].filter(drive => drive != null);
  if (!legs.length) return { trip, hub };
  const usual: Empty = drives.end || hub ? {} : trip;
  const sum = (own: number | undefined, of: (drive: Drive) => number) => legs.reduce((total, drive) => total + of(drive), own ?? 0);
  return {
    trip: {
      ...trip,
      returnMiles: sum(usual.returnMiles, drive => drive.miles),
      returnHours: sum(usual.returnHours, drive => drive.minutes / 60),
      returnTolls: round2(sum(usual.returnTolls, drive => drive.tolls_out ?? drive.tolls)),
    },
    hub: false,
  };
}

export type OwnRate =
  | { status: "hidden" }
  | { status: "loading" }
  | { status: "needsInputs"; endsAtHub: boolean; rates: ReturnType<typeof calcRates> }
  | {
      status: "ready";
      result: CalcResult;
      /** The least to charge for the trip as it's quoted, any waiting included: the hourly goal once the car, gas and tolls are paid. */
      minimum: number;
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
export function useOwnRate({ catalog, from, to, round, sheetTotal, draft, waitHours = 0, listed: given, typed: typedOver = false, empty = { start: null, end: null } }: {
  catalog: Catalog; from: string; to: string; round: boolean; sheetTotal: number | null; draft: RateDraft | null;
  /** The route's price-list row, with its Google miles and minutes; looked up in the catalog when not given. */
  listed?: { miles?: number | null; minutes?: number | null; tolls?: number | null };
  /** Waiting the quote charges for by the hour, counted as time worked. */
  waitHours?: number;
  /** The row's miles or minutes were typed on the quote, so they stand in place of a past job's. */
  typed?: boolean;
  /** The drives from the start base and to the end base, where they're set. */
  empty?: EmptyDrives;
}): OwnRate {
  const ledger = useLedger();
  if (ledger.userId == null) return { status: "hidden" };
  if (!ledger.data) return { status: "loading" };
  const { settings, rentals, jobs, drives } = ledger.data;
  const rental = rentalOn(rentals, todayNY());
  const hub = round || endsAtHub(catalog, settings, to);
  const keyOf = (name: string | null) => placeKey(catalog.resolvePlace(name ?? ""));
  // A past job's miles can hold its own drive out, so with a base set the route's own miles stand in.
  const overJob = typedOver || ((empty.start != null || empty.end != null) && given?.miles != null);
  const past = overJob ? null : prefillFromJobs({ from, to }, jobs, drives, keyOf, endsAtHub(catalog, settings, to));
  const pastInputs: RateDraft | null = past
    ? round
      ? { miles: past.miles * 2, hours: past.hours * 2 }
      : { miles: past.miles, hours: past.hours, returnMiles: past.returnMiles, returnHours: past.returnHours }
    : null;
  // With no past job on the route, the route's Google Maps miles and minutes (stored with the price list) fill in;
  // the drive back empty is the same road the other way.
  const listed = past ? null : (given ?? catalog.findFare(from, to)?.fare);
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
  const rated = withEmptyDrives(trip, hub, empty);
  const result = calcFare(rated.trip, settings, rental, rated.hub);
  // A past job brings miles and time but no tolls; what the trip costs still counts the route's own.
  const own = past && given && draft?.tolls == null ? mapsDraft(given, round, hub) : null;
  const waited = withEmptyDrives({ ...trip, ...(own ? { tolls: own.tolls, returnTolls: own.returnTolls } : {}), waitHours: (Number(trip.waitHours) || 0) + waitHours }, hub, empty);
  // Counted by the day, the car is paid whatever the trip, so a trip's take-home leaves it out.
  const byDay = settings.carRecovery === "day";
  const at = (fare: number) => {
    const trip = calcFare({ ...waited.trip, adjustedFare: fare }, settings, rental, waited.hub);
    if (!byDay) return trip;
    const takeHome = round2(trip.takeHome + trip.recovery);
    return { ...trip, recovery: 0, expenses: round2(trip.expenses - trip.recovery), takeHome,
      effectivePerHour: trip.totalHours > 0 ? round2(takeHome / trip.totalHours) : null };
  };
  const minimum = calcFare(waited.trip, settings, rental, waited.hub).suggestedFare;
  const sheetTakeHome = sheetTotal == null ? null : at(sheetTotal).takeHome;
  const typed = draft && (draft.miles != null || draft.hours != null);
  return {
    status: "ready",
    result,
    minimum,
    sheetTakeHome,
    at,
    endsAtHub: hub || empty.end != null,
    inputs,
    from: typed ? { kind: "typed" } : past ? { kind: "job", date: past.jobDate } : maps ? { kind: "maps" } : { kind: "typed" },
  };
}
