import { z } from "zod";

/** What a shared fare link shows the rider. Stored in shares.public_fare; read back with fl_get_public_fare. */
export const PublicFare = z.object({
  from: z.string().max(250).nullish(),
  to: z.string().max(250).nullish(),
  round: z.boolean().nullish(),
  amount: z.string().min(1).max(40),
  lines: z
    .array(z.object({ label: z.string().max(100), amount: z.number().finite() }))
    .max(16)
    .nullish(),
  /** Whether the driver lists the lines on the fare itself; the breakdown behind (i) always names them. Older links that carry lines list them. */
  showLines: z.boolean().nullish(),
  /** Where the base price came from, so the rider's breakdown can show how it was made. */
  basis: z
    .object({
      source: z.enum(["sheet", "formula", "community", "zone", "rate", "custom"]),
      /** The listed price for this trip (one way or round), before add-ons. */
      price: z.number().finite().nullish(),
      /** The formula's one way, miles, minutes and tolls. */
      oneWay: z.number().finite().nullish(),
      miles: z.number().finite().nullish(),
      minutes: z.number().finite().nullish(),
      tolls: z.number().finite().nullish(),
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
