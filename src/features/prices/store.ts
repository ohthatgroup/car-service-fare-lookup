import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "../../lib/supabase";
import { OWNER_ID, useAccount } from "../account";

/**
 * Saved prices for routes. The owner's are the public fare that everyone sees; another signed-in driver's
 * are theirs alone. The database shows each phone the owner's and its own, nothing else.
 */
export const RoutePrice = z.object({
  user_id: z.string(),
  from_key: z.string(),
  to_key: z.string(),
  one_way: z.coerce.number().positive().nullable(),
  round_trip: z.coerce.number().positive().nullable(),
});
export type RoutePrice = z.infer<typeof RoutePrice>;

/** The price to quote from a saved one: your own if you saved one, else the owner's public fare. */
export type KnownPrice = { oneWay: number | null; round: number | null; mine: boolean; public: boolean };

/** How a place is matched: case, spacing and punctuation don't count. */
export const priceKey = (place: string) => place.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export async function fetchRoutePrices(): Promise<RoutePrice[]> {
  const { data, error } = await supabase.from("fl2_route_prices").select("user_id, from_key, to_key, one_way, round_trip");
  if (error) throw new Error("Couldn’t load saved prices.");
  return (data ?? []).flatMap(row => {
    const parsed = RoutePrice.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export function useRoutePrices() {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  return useQuery({ queryKey: ["route-prices", userId], queryFn: fetchRoutePrices, staleTime: 60_000 });
}

/** The saved price for a route, either way round: yours first, then the owner's. */
export function knownPrice(rows: readonly RoutePrice[], userId: string | null, from: string, to: string): KnownPrice | null {
  const a = priceKey(from);
  const b = priceKey(to);
  const forRoute = (row: RoutePrice) => (row.from_key === a && row.to_key === b) || (row.from_key === b && row.to_key === a);
  const exactFirst = (rowsOf: RoutePrice[]) => rowsOf.find(row => row.from_key === a && row.to_key === b) ?? rowsOf[0];
  const mine = userId ? exactFirst(rows.filter(row => row.user_id === userId && forRoute(row))) : undefined;
  const owner = exactFirst(rows.filter(row => row.user_id === OWNER_ID && forRoute(row)));
  const row = mine ?? owner;
  if (!row) return null;
  return { oneWay: row.one_way, round: row.round_trip, mine: !!mine, public: row.user_id === OWNER_ID };
}

/**
 * Save or clear your prices for a route. A trip left out keeps its saved price; null clears it.
 * Clearing both removes the route's saved price.
 */
export function useSaveRoutePrice() {
  const queryClient = useQueryClient();
  const account = useAccount();
  return async (from: string, to: string, prices: { oneWay?: number | null; round?: number | null }) => {
    if (account.status !== "signedIn") throw new Error("Sign in to save prices.");
    const from_key = priceKey(from);
    const to_key = priceKey(to);
    const { data: stored, error: readError } = await supabase.from("fl2_route_prices").select("one_way, round_trip")
      .eq("user_id", account.userId).eq("from_key", from_key).eq("to_key", to_key).maybeSingle();
    if (readError) throw new Error("Your price didn’t save. Try again.");
    const next = {
      one_way: prices.oneWay !== undefined ? prices.oneWay : (stored?.one_way ?? null),
      round_trip: prices.round !== undefined ? prices.round : (stored?.round_trip ?? null),
    };
    const { error } = next.one_way == null && next.round_trip == null
      ? await supabase.from("fl2_route_prices").delete().eq("user_id", account.userId).eq("from_key", from_key).eq("to_key", to_key)
      : await supabase.from("fl2_route_prices").upsert({
        user_id: account.userId, from_key, to_key, from_place: from.trim(), to_place: to.trim(), ...next, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,from_key,to_key" });
    if (error) throw new Error("Your price didn’t save. Try again.");
    await queryClient.invalidateQueries({ queryKey: ["route-prices"] });
  };
}
