import { z } from "zod";
import { AreaKey } from "../pricing";

export type FareLine = { label: string; amount: number };
/** A shared fare keeps at most this many lines, each label at most LABEL_MAX characters. */
export const LINES_MAX = 16;
const LABEL_MAX = 100;
const PLACE_MAX = 250;

/**
 * The lines as a link can carry them: labels cut to length, and past the limit the rest added up as one
 * "Other charges" line, so the parts still reach the total. Used when a fare is saved and when it is read.
 */
export function fitLines(lines: readonly FareLine[]): FareLine[] {
  const fitted = lines.map(line => ({ label: line.label.slice(0, LABEL_MAX), amount: line.amount }));
  if (fitted.length <= LINES_MAX) return fitted;
  const kept = fitted.slice(0, LINES_MAX - 1);
  const rest = fitted.slice(LINES_MAX - 1).reduce((sum, line) => sum + line.amount, 0);
  return [...kept, { label: "Other charges", amount: Math.round(rest * 100) / 100 }];
}

const place = z.string().transform(text => text.slice(0, PLACE_MAX));

/** What a shared fare link shows the rider. Stored in shares.public_fare; read back with fl_get_public_fare. */
export const PublicFare = z.object({
  from: place.nullish(),
  to: place.nullish(),
  round: z.boolean().nullish(),
  amount: z.string().min(1).max(40),
  lines: z
    .array(z.object({ label: z.string(), amount: z.number().finite() }))
    .transform(fitLines)
    .nullish(),
  /** Whether the driver lists the lines on the fare itself; the breakdown behind (i) always names them. Older links that carry lines list them. */
  showLines: z.boolean().nullish(),
  /** Whether the lines start with the formula itself (miles, minutes, tolls, rounding), for a calculated price. */
  showFormula: z.boolean().nullish(),
  /** Where the base price came from, so the rider's breakdown can show how it was made. */
  basis: z
    .object({
      source: z.enum(["sheet", "formula", "community", "zone", "rate", "custom"]),
      /** The town whose sheet the price is on, where the route itself doesn't name it, as on a ride inside Borough Park. */
      sheetOf: place.nullish(),
      /** The listed price for this trip (one way or round), before add-ons. */
      price: z.number().finite().nullish(),
      /** The formula's one way, miles, minutes and tolls. */
      oneWay: z.number().finite().nullish(),
      miles: z.number().finite().nullish(),
      minutes: z.number().finite().nullish(),
      tolls: z.number().finite().nullish(),
      /** The Borough Park area whose rates the formula used, tolls included. */
      area: AreaKey.nullish(),
    })
    .nullish()
    .catch(null),
  vehicle: z
    .object({
      name: z.string().max(80).nullish(),
      photo: z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).nullish().catch(null),
    })
    .nullish(),
});
export type PublicFare = z.infer<typeof PublicFare>;

/** A fare link code: 32 lower-case hex characters, from a UUID without its dashes. */
export const FARE_CODE = /^[a-f0-9]{32}$/;

export function newFareCode(): string {
  return crypto.randomUUID().replaceAll("-", "");
}

/** The short link a rider gets. The server turns /s/v… into a page with a preview image for WhatsApp. */
export function fareLinkFor(origin: string, code: string): string {
  return origin + "/s/v" + code;
}

/**
 * A link that needs no database: used when the phone has no signal, so the driver can still send a price.
 * The server shows route and amount in the preview from the query string.
 */
export function offlineFareLink(origin: string, fare: PublicFare): string {
  const params = new URLSearchParams();
  if (fare.from) params.set("f", fare.from);
  if (fare.to) params.set("t", fare.to);
  if (fare.round) params.set("trip", "round");
  params.set("a", fare.amount);
  return origin + "/q?" + params.toString();
}

/** Older links call the larger-vehicle option "Mini van"; it shows under today's name. */
export function lineLabel(label: string): string {
  return label === "Mini van" ? "Minivan / SUV (8 passenger)" : label;
}

/**
 * The text a share carries alongside the link, so the rider sees the price and the car in the
 * message itself, not just a link. First line: the amount. Second line: the car — the owner's
 * vehicle name, and the mini van line's name (the driver's own, if set) when the fare is a minivan fare. Nothing else: the route and
 * the rest of the fare ride on the link itself.
 */
export function shareTextFor(fare: PublicFare, minivanLabel?: string | null): string {
  const car: string[] = [];
  if (fare.vehicle?.name) car.push(fare.vehicle.name);
  const own = minivanLabel?.trim();
  const van = (fare.lines ?? []).find(line => lineLabel(line.label) === "Minivan / SUV (8 passenger)" || (!!own && line.label === own));
  if (van) car.push(lineLabel(van.label));
  return car.length > 0 ? `${fare.amount}\n${car.join(" · ")}` : fare.amount;
}

/** A fare as it is saved for a link: the route and lines cut to what a link can carry, so the rider can always open it. */
export function fitForSharing(fare: PublicFare): PublicFare {
  return {
    ...fare,
    from: fare.from?.slice(0, PLACE_MAX) ?? fare.from,
    to: fare.to?.slice(0, PLACE_MAX) ?? fare.to,
    lines: fare.lines ? fitLines(fare.lines) : fare.lines,
  };
}
