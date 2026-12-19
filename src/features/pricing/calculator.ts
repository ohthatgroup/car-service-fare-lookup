// Cost-based rate for a trip: time at the passenger rate, fuel at cost, tolls and parking passed through,
// and the empty drive back unless the trip ends in an operating zone. No mileage fee.

export type CalcConfig = {
  monthlyFixed?: number | null;
  targetHours?: number | null;
  earningsTarget?: number | null;
  gasPrice?: number | null;
  mpg?: number | null;
  hourlyMiles?: number | null;
};
export const CALC_DEFAULTS = { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6 } as const;

/** worked_hours: hours worked in the rental so far, when known. */
export type Rental = { fixed_cost: number; planned_hours: number; worked_hours?: number | null };

/** Numbers may arrive as text from form fields; blank means zero. */
type Amount = number | string | null | undefined;
export type CalcTrip = {
  pricing?: "trip" | "hourly";
  mode?: "oneway" | "round";
  miles?: Amount;
  hours?: Amount;
  waitHours?: Amount;
  tolls?: Amount;
  parking?: Amount;
  returnMiles?: Amount;
  returnHours?: Amount;
  returnTolls?: Amount;
  adjustedFare?: Amount;
  /** Price per hour for this trip only, overriding the passenger rate from settings; blank means the default. */
  passengerPerHr?: Amount;
};

export const round2 = (n: number) => Math.round(n * 100) / 100;
/** Fuel is priced per thousandth: $0.278 a mile, not $0.28. */
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
const roundToNearest50c = (n: number) => Math.round(n * 2) / 2;
const roundToNearest5 = (n: number) => Math.round(n / 5) * 5;
const amount = (value: Amount) => Math.max(0, parseFloat(String(value ?? "")) || 0);

/**
 * The car's cost an hour: its price over the planned hours, or over the hours actually worked once they pass the plan,
 * so the hours worked never add up to more than the car cost.
 */
export function rentalRecoveryRate(rental: Rental): number {
  const planned = Number(rental.planned_hours);
  const worked = Number(rental.worked_hours ?? 0);
  if (worked > planned) return Number(rental.fixed_cost) / worked;
  return round2(Number(rental.fixed_cost) / planned);
}

/** How the car's cost counts against what the driver makes: by each hour worked, or by each day of the rental. */
export type CarRecovery = "hour" | "day";

/** Days a rental runs, from its first day up to the day it ends before. */
export function rentalDays(rental: { starts_on: string; ends_before: string }): number {
  return Math.max(1, Math.round((Date.parse(rental.ends_before + "T12:00:00Z") - Date.parse(rental.starts_on + "T12:00:00Z")) / 86_400_000));
}

/** The rental's cost a day: what it costs over the days it runs. */
export function rentalDailyRate(rental: { fixed_cost: number; starts_on: string; ends_before: string }): number {
  return round2(Number(rental.fixed_cost) / rentalDays(rental));
}

export function calcRates(cfg: CalcConfig, rental: Rental | null = null) {
  const monthlyFixed = Number(cfg.monthlyFixed) >= 0 ? Number(cfg.monthlyFixed) : CALC_DEFAULTS.monthlyFixed;
  const targetHours = Number(cfg.targetHours) > 0 ? Number(cfg.targetHours) : CALC_DEFAULTS.targetHours;
  const earningsTarget = Number(cfg.earningsTarget) || 0;
  const mpg = Number(cfg.mpg) > 0 ? Number(cfg.mpg) : 12.6;
  const vehiclePerHr = rental ? rentalRecoveryRate(rental) : round2(monthlyFixed / targetHours);
  const passengerPerHr = roundToNearest50c(vehiclePerHr + earningsTarget);
  const fuelPerMile = round3((Number(cfg.gasPrice) || 0) / mpg);
  const averageMiles = cfg.hourlyMiles == null ? null : Number(cfg.hourlyMiles);
  const hourlyMiles = Number.isFinite(averageMiles) && (averageMiles as number) >= 0 ? (averageMiles as number) : null;
  const hourlyFee = hourlyMiles == null ? null : round2(passengerPerHr + hourlyMiles * fuelPerMile);
  return { vehiclePerHr, passengerPerHr, fuelPerMile, hourlyMiles, hourlyFee };
}

/** endsAtHub: the trip ends in one of the driver's operating zones, so there is no return leg to charge. */
export function calcFare(trip: CalcTrip, cfg: CalcConfig, rental: Rental | null, endsAtHub: boolean) {
  const rates = calcRates(cfg, rental);
  const hourly = trip.pricing === "hourly";
  // A per-trip price per hour overrides the passenger rate for time and waiting only; the empty drive
  // back stays at the car's cost, and the default in settings never changes.
  const passengerPerHr = amount(trip.passengerPerHr) > 0 ? amount(trip.passengerPerHr) : rates.passengerPerHr;
  const hourlyFee = rates.hourlyMiles == null ? null : round2(passengerPerHr + rates.hourlyMiles * rates.fuelPerMile);
  const hours = amount(trip.hours);
  const miles = hourly ? hours * (rates.hourlyMiles ?? 0) : amount(trip.miles);
  const waitHours = amount(trip.waitHours);
  const tolls = amount(trip.tolls);
  const parking = amount(trip.parking);
  const hubNear = endsAtHub;
  const returnMiles = hubNear ? 0 : amount(trip.returnMiles);
  const returnHours = hubNear ? 0 : amount(trip.returnHours);
  const returnTolls = hubNear ? 0 : amount(trip.returnTolls);
  const timeCharge = hours * passengerPerHr;
  const waitCharge = waitHours * passengerPerHr;
  const fuelCharge = miles * rates.fuelPerMile;
  const tollsParking = tolls + parking;
  const returnCharge = hubNear ? 0 : returnMiles * rates.fuelPerMile + returnHours * rates.vehiclePerHr + returnTolls;
  const total = timeCharge + waitCharge + fuelCharge + tollsParking + returnCharge;
  const suggestedFare = hourly
    ? round2(hours * (hourlyFee ?? 0) + waitCharge + tollsParking + returnCharge)
    : roundToNearest5(total);
  const fare = trip.adjustedFare != null && trip.adjustedFare !== "" ? Number(trip.adjustedFare) : suggestedFare;
  const fuelCost = round2((miles + returnMiles) * rates.fuelPerMile);
  const totalHours = round2(hours + waitHours + returnHours);
  const recovery = round2(totalHours * rates.vehiclePerHr);
  const expenses = round2(fuelCost + tollsParking + returnTolls + recovery);
  const takeHome = round2(fare - expenses);
  const effectivePerHour = totalHours > 0 ? round2(takeHome / totalHours) : null;
  return {
    rates, hourly, miles, hours, waitHours, tolls, parking, hubNear, returnMiles, returnHours, returnTolls,
    timeCharge: round2(timeCharge), waitCharge: round2(waitCharge), fuelCharge: round2(fuelCharge),
    tollsParking: round2(tollsParking), returnCharge: round2(returnCharge),
    suggestedFare, fare, fuelCost, recovery, expenses, takeHome, totalHours, effectivePerHour,
  };
}
export type CalcResult = ReturnType<typeof calcFare>;
