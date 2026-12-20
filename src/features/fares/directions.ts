import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "../../lib/supabase";
import { formulaPrice, formulaRoundTrip } from "./formula";
import type { FareMatch } from "./catalog";

/** A route's drive from Google: one-way miles and minutes at a weekday 11 AM, and E-ZPass tolls out and back. */
export const Drive = z.object({
  miles: z.number().nonnegative(),
  minutes: z.number().nonnegative(),
  tolls: z.number().nonnegative(),
  /** Of those tolls, the trip's own and the drive back's (drives kept before the split have neither). */
  tolls_out: z.number().nonnegative().nullish(),
  tolls_back: z.number().nonnegative().nullish(),
  /** The trip's road as Google draws it (an encoded polyline), for the map. */
  polyline: z.string().nullish(),
});
export type Drive = z.infer<typeof Drive>;

/**
 * A route's drive as far as the app knows it without asking Google: the kept drive, or none yet. `ready` says a
 * press of Get price can ask: both places are pinned and the driver has a Google key.
 */
export type DriveState = { kind: "drive"; drive: Drive } | { kind: "none"; ready: boolean } | { kind: "notFound" };

const NoDrive = z.object({ none: z.literal(true), ready: z.boolean() });

/**
 * The drive for two places. Without `ask` it only reads what is kept and Google isn't called; with it (a press of
 * Get price) Google is asked. A failure (no key, too many asks, Google down) throws, so it isn't kept.
 */
export async function fetchDrive(from: string, to: string, ask = false): Promise<DriveState> {
  const { data, error } = await supabase.functions.invoke<unknown>("directions", { body: { from, to, ...(ask ? { ask: true } : {}) } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 404) return { kind: "notFound" };
    throw new Error(status === 403 ? "No Google key" : "No drive yet");
  }
  const drive = Drive.safeParse(data);
  if (drive.success) return { kind: "drive", drive: drive.data };
  const none = NoDrive.safeParse(data);
  return none.success ? { kind: "none", ready: none.data.ready } : { kind: "none", ready: false };
}

// "drive2": drives kept on the phone before the tolls were split are asked for again.
const driveKey = (from: string, to: string) => ["drive2", from.trim().toLowerCase(), to.trim().toLowerCase()];

/** The kept drive for a route; never asks Google. */
export function useDrive(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: driveKey(from, to),
    queryFn: () => fetchDrive(from, to),
    enabled,
    staleTime: 24 * 3600_000,
    retry: false,
  });
}

/** Get price: asks Google for the route once, on a press, and keeps the answer, found or not, for this quote. */
export function useGetPrice(from: string, to: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => fetchDrive(from, to, true),
    onSuccess: state => queryClient.setQueryData(driveKey(from, to), state),
  });
}

/**
 * A route the sheet doesn't list, priced by the formula from its drive, in the shape the quote prices sheet routes.
 * Only the trip's own tolls go into the price (the owner's pick, Dec 20, 2026), not the drive back's; a drive kept
 * before the split counts its tolls whole.
 */
export function calculatedFare(from: string, to: string, drive: Drive): FareMatch {
  const tolls = drive.tolls_out ?? drive.tolls;
  const price = formulaPrice(drive.miles, drive.minutes, tolls);
  return {
    reversed: false,
    fare: {
      id: 0, from_place: from, to_place: to, category: "", note: null, origin: "calculated",
      price: "$" + price.toFixed(2), round_trip: "$" + formulaRoundTrip(price).toFixed(2),
      miles: drive.miles, minutes: drive.minutes, tolls,
      tolls_out: drive.tolls_out ?? null, tolls_back: drive.tolls_back ?? null,
    },
  };
}

/** A calculated price again with other tolls in it (the Tolls menu's Trip and return), rounded as any calculated price. */
export function withTolls(match: FareMatch, tolls: number): FareMatch {
  const price = formulaPrice(match.fare.miles ?? 0, match.fare.minutes ?? 0, tolls);
  return { ...match, fare: { ...match.fare, tolls, price: "$" + price.toFixed(2), round_trip: "$" + formulaRoundTrip(price).toFixed(2) } };
}

/** Google's encoded polyline as [longitude, latitude] points, the order maps take. */
export function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += next();
    lng += next();
    points.push([lng / 1e5, lat / 1e5]);
  }
  return points;
}
