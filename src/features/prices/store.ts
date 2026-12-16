import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "../../lib/supabase";
import { OWNER_ID, useAccount } from "../account";

/**
 * Saved prices for routes, in two kinds: "My price", a driver's own that only they see, and the owner's
 * "Base price", the public fare everyone sees. The database shows each phone the base prices and its own.
 */
export const RoutePrice = z.object({
  user_id: z.string(),
  from_key: z.string(),
  to_key: z.string(),
  one_way: z.coerce.number().positive().nullable(),
  round_trip: z.coerce.number().positive().nullable(),
  kind: z.enum(["mine", "base"]).catch("mine"),
});
export type RoutePrice = z.infer<typeof RoutePrice>;

export type PriceKind = RoutePrice["kind"];
/** The price to quote from a saved one: your own if you saved one, else the owner's base price. */
export type KnownPrice = { oneWay: number | null; round: number | null; kind: PriceKind };

/** How a place is matched: case, spacing and punctuation don't count. */
export const priceKey = (place: string) => place.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export async function fetchRoutePrices(): Promise<RoutePrice[]> {
  const { data, error } = await supabase.from("fl2_route_prices").select("user_id, kind, from_key, to_key, one_way, round_trip");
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

/** The saved price for a route, either way round: your own first, then the owner's base price. */
export function knownPrice(rows: readonly RoutePrice[], userId: string | null, from: string, to: string): KnownPrice | null {
  const a = priceKey(from);
  const b = priceKey(to);
  const forRoute = (row: RoutePrice) => (row.from_key === a && row.to_key === b) || (row.from_key === b && row.to_key === a);
  const exactFirst = (rowsOf: RoutePrice[]) => rowsOf.find(row => row.from_key === a && row.to_key === b) ?? rowsOf[0];
  const mine = userId ? exactFirst(rows.filter(row => row.user_id === userId && row.kind === "mine" && forRoute(row))) : undefined;
  const base = exactFirst(rows.filter(row => row.user_id === OWNER_ID && row.kind === "base" && forRoute(row)));
  const row = mine ?? base;
  if (!row) return null;
  return { oneWay: row.one_way, round: row.round_trip, kind: mine ? "mine" : "base" };
}

/**
 * Save or clear your price for a route, as My price or (the owner only) the Base price. A trip left out
 * keeps its saved price; null clears it. Clearing both removes the route's saved price.
 */
export function useSaveRoutePrice() {
  const queryClient = useQueryClient();
  const account = useAccount();
  return async (from: string, to: string, prices: { oneWay?: number | null; round?: number | null }, kind: PriceKind = "mine") => {
    if (account.status !== "signedIn") throw new Error("Sign in to save prices.");
    if (kind === "base" && !account.owner) throw new Error("Only the owner sets the base price.");
    const from_key = priceKey(from);
    const to_key = priceKey(to);
    const { data: stored, error: readError } = await supabase.from("fl2_route_prices").select("one_way, round_trip")
      .eq("user_id", account.userId).eq("kind", kind).eq("from_key", from_key).eq("to_key", to_key).maybeSingle();
    if (readError) throw new Error("Your price didn’t save. Try again.");
    const next = {
      one_way: prices.oneWay !== undefined ? prices.oneWay : (stored?.one_way ?? null),
      round_trip: prices.round !== undefined ? prices.round : (stored?.round_trip ?? null),
    };
    const { error } = next.one_way == null && next.round_trip == null
      ? await supabase.from("fl2_route_prices").delete().eq("user_id", account.userId).eq("kind", kind).eq("from_key", from_key).eq("to_key", to_key)
      : await supabase.from("fl2_route_prices").upsert({
        user_id: account.userId, kind, from_key, to_key, from_place: from.trim(), to_place: to.trim(), ...next, updated_at: new Date().toISOString(),
      }, { onConflict: "user_id,kind,from_key,to_key" });
    if (error) throw new Error("Your price didn’t save. Try again.");
    await queryClient.invalidateQueries({ queryKey: ["route-prices"] });
  };
}
