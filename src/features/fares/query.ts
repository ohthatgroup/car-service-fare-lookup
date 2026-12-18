import { useQuery, useQueryClient } from "@tanstack/react-query";
import { setPricing, type PricingConfig } from "../pricing";
import { supabase } from "../../lib/supabase";
import { buildCatalog } from "./catalog";
import { BaseRule, FareRow, GridCell, type CatalogData } from "./types";

/** The rows that read right; one bad row can't blank the whole list. */
function validRows<T>(schema: { safeParse: (row: unknown) => { success: true; data: T } | { success: false } }, rows: readonly unknown[] | null): T[] {
  return (rows ?? []).flatMap(row => {
    const parsed = schema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export async function fetchCatalog(): Promise<CatalogData> {
  const [fares, grid, rules, pricing] = await Promise.all([
    // Every column, so the formula's miles, minutes and tolls come along where a fare has them.
    supabase.from("fares").select("*")
      .order("from_place").order("to_place"),
    supabase.from("grid_cells").select("base,row_index,row_label,col_index,col_label,price")
      .order("base").order("row_index").order("col_index"),
    supabase.from("base_rules").select("base,airport_pickup_fee,minivan_brackets,grid_label"),
    supabase.from("fl2_pricing" as never).select("config, updated_at").maybeSingle(),
  ]);
  const error = fares.error ?? grid.error ?? rules.error;
  if (error) throw new Error("Couldn’t load prices: " + error.message);
  // Pricing that can't be read prices with the built-in values; the price list still loads.
  return { fares: validRows(FareRow, fares.data), grid: validRows(GridCell, grid.data), rules: validRows(BaseRule, rules.data), pricing: (pricing.data as { config?: unknown } | null)?.config ?? {},
    pricingAt: (pricing.data as { updated_at?: string } | null)?.updated_at ?? "" };
}

/**
 * The fare sheet. Cached on the phone (see app/queryClient.ts), so quotes work with no signal;
 * refreshed in the background whenever there is signal.
 */
export function useCatalog({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["catalog"],
    enabled,
    queryFn: fetchCatalog,
    select: buildCatalog,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
  });
}

/** Loads the owner's pricing on its own, for a screen that doesn't load the whole price list (a shared fare). */
export function useOwnerPricing() {
  return useQuery({
    queryKey: ["pricing"],
    queryFn: async () => {
      const { data } = await supabase.from("fl2_pricing" as never).select("config, updated_at").maybeSingle();
      const row = data as { config?: unknown; updated_at?: string } | null;
      setPricing(row?.config ?? {}, row?.updated_at ?? "");
      return row ?? null;
    },
    staleTime: 10 * 60 * 1000,
  });
}

/** For the owner: keeps new pricing for every quote, then reloads the price list that carries it. */
export function useSavePricing() {
  const queryClient = useQueryClient();
  return async (config: PricingConfig) => {
    const savedAt = new Date().toISOString();
    const { error } = await supabase.from("fl2_pricing" as never).upsert({ id: 1, config, updated_at: savedAt } as never);
    if (error) throw new Error("Couldn’t save pricing. Try again.");
    setPricing(config, savedAt);
    // The price list reloads in the background; the new pricing counts from now on.
    void queryClient.invalidateQueries({ queryKey: ["catalog"] });
  };
}
