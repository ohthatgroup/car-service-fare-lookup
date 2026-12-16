import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "../../lib/supabase";
import { formulaPrice, formulaRoundTrip } from "./formula";
import type { FareMatch } from "./catalog";

/** A route's drive from Google: one-way miles and minutes at a weekday 11 AM, and E-ZPass tolls out and back. */
export const Drive = z.object({ miles: z.number().nonnegative(), minutes: z.number().nonnegative(), tolls: z.number().nonnegative() });
export type Drive = z.infer<typeof Drive>;

/**
 * The drive for any two places. Null when Google finds no route; a failure (no maps key yet, too many asks,
 * Google down) throws, so it isn't kept and the next look asks again.
 */
export async function fetchDrive(from: string, to: string): Promise<Drive | null> {
  const { data, error } = await supabase.functions.invoke<unknown>("directions", { body: { from, to } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 404) return null;
    throw new Error("No drive yet");
  }
  const parsed = Drive.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export function useDrive(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ["drive", from.trim().toLowerCase(), to.trim().toLowerCase()],
    queryFn: () => fetchDrive(from, to),
    enabled,
    staleTime: 24 * 3600_000,
    retry: false,
  });
}

/** A route the sheet doesn't list, priced by the formula from its drive, in the shape the quote prices sheet routes. */
export function calculatedFare(from: string, to: string, drive: Drive): FareMatch {
  const price = formulaPrice(drive.miles, drive.minutes, drive.tolls);
  return {
    reversed: false,
    fare: {
      id: 0, from_place: from, to_place: to, category: "", note: null, origin: "calculated",
      price: "$" + price.toFixed(2), round_trip: "$" + formulaRoundTrip(price).toFixed(2),
      miles: drive.miles, minutes: drive.minutes, tolls: drive.tolls,
    },
  };
}
