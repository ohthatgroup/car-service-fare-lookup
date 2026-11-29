import { useQuery } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { FARE_CODE, PublicFare } from "./publicFare";

export async function fetchSharedFare(code: string): Promise<PublicFare> {
  if (!FARE_CODE.test(code)) throw new Error("This fare link isn’t complete.");
  const { data, error } = await supabase.rpc("fl_get_public_fare", { p_code: code });
  if (error) throw new Error("Couldn’t load this fare.");
  const fare = PublicFare.safeParse(data);
  if (!fare.success) throw new Error("This fare link has expired or was never saved.");
  return fare.data;
}

export function useSharedFare(code: string | undefined) {
  return useQuery({
    queryKey: ["shared-fare", code],
    queryFn: () => fetchSharedFare(code ?? ""),
    enabled: !!code,
    staleTime: Infinity,
    retry: 1,
  });
}

/** Fares sent as /#fare={…} carry themselves, with no database lookup. */
export function fareFromHash(hash: string): PublicFare | null {
  const raw = new URLSearchParams(hash.replace(/^#/, "")).get("fare");
  if (!raw) return null;
  try {
    const fare = PublicFare.safeParse(JSON.parse(raw));
    return fare.success ? fare.data : null;
  } catch {
    return null;
  }
}
