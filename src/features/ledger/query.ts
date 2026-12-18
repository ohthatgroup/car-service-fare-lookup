import { useQuery } from "@tanstack/react-query";
import { onWorkDays } from "./workDays";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";
import type { Json } from "../../lib/database.types";
import { claimDeviceTrips, syncDeviceSettings, type SettingsApi, type TripsApi } from "./deviceSettings";
import { setWorkHours } from "./dates";
import { Ledger } from "./types";

export function settingsApi(userId: string): SettingsApi {
  return {
    async read() {
      const { data, error } = await supabase.from("calc_configs").select("config,updated_at").eq("user_id", userId).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { config: (data.config ?? {}) as Record<string, unknown>, updated_at: data.updated_at } : null;
    },
    async write(config, updatedAt, previous) {
      const row = { config: config as Json, updated_at: updatedAt };
      const request = previous
        ? supabase.from("calc_configs").update(row).eq("user_id", userId).eq("updated_at", previous.updated_at ?? "")
        : supabase.from("calc_configs").upsert({ user_id: userId, ...row }, { onConflict: "user_id", ignoreDuplicates: true });
      const { data, error } = await request.select("config");
      if (error) throw new Error(error.message);
      return (data?.[0]?.config as Record<string, unknown> | undefined) ?? null;
    },
  };
}

function tripsApi(userId: string): TripsApi {
  return {
    async savedIds() {
      const { data, error } = await supabase.from("calc_trips").select("trip_id").eq("user_id", userId);
      if (error) throw new Error(error.message);
      return (data ?? []).map(row => row.trip_id);
    },
    async add(tripId, trip) {
      const { error } = await supabase.from("calc_trips").upsert({ user_id: userId, trip_id: tripId, trip: trip as Json }, { onConflict: "user_id,trip_id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    },
  };
}

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Every row, a page at a time: the server answers at most 1,000 rows a request, and All time needs them all. */
async function everyRow<T>(page: (from: number, to: number) => Page<T>, size = 1000): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if ((data ?? []).length < size) return { data: rows, error: null };
  }
}

export async function fetchLedger(userId: string): Promise<Ledger> {
  void claimDeviceTrips(userId, localStorage, tripsApi(userId)).catch(() => undefined);
  const [settings, rentals, jobs, drives, expenses, purchases, allocations, payments, reconciliations] = await Promise.all([
    syncDeviceSettings(userId, localStorage, settingsApi(userId)),
    supabase.from("fl2_rentals").select("id,starts_on,ends_before,fixed_cost,planned_hours,hourly_goal,vehicle_name,repayment_required")
      .eq("user_id", userId).order("starts_on"),
    everyRow((a, b) => supabase.from("fl2_jobs").select("id,business_date,pickup,destination,customer,status,review_state,fare,working_minutes,waiting_minutes,driving_minutes,rental_id,rental_hourly_snapshot,started_at,ended_at,notes,source,created_at,drive_ids")
      .eq("user_id", userId).order("business_date", { ascending: false }).order("id").range(a, b)),
    everyRow((a, b) => supabase.from("fl2_segments").select("id,job_id,business_date,started_at,ended_at,category,source,source_key,origin,destination,distance_mi,duration_minutes,reported_fuel_cost,fuel_gallons")
      .eq("user_id", userId).order("business_date", { ascending: false }).order("id").range(a, b)),
    everyRow((a, b) => supabase.from("fl2_expenses").select("id,job_id,job_ids,business_date,category,amount,review_state,source,notes,source_key").eq("user_id", userId).order("id").range(a, b)),
    everyRow((a, b) => supabase.from("fl2_fuel_purchases").select("id,business_date,purchased_at,amount,gallons,source_key").eq("user_id", userId).order("id").range(a, b)),
    everyRow((a, b) => supabase.from("fl2_fuel_allocations").select("segment_id,allocated_cost,method").eq("user_id", userId).order("segment_id").range(a, b)),
    everyRow((a, b) => supabase.from("fl2_payments").select("id,job_id,received_on,received_at,method,amount,source_key").eq("user_id", userId).order("id").range(a, b)),
    everyRow((a, b) => supabase.from("fl2_reconciliations").select("business_date,state,reviewed_at,notes").eq("user_id", userId).order("business_date").range(a, b)),
  ]);
  const error = rentals.error ?? jobs.error ?? drives.error ?? expenses.error ?? purchases.error ?? allocations.error ?? payments.error ?? reconciliations.error;
  if (error) throw new Error("Couldn’t load your ledger: " + error.message);
  return onWorkDays(Ledger.parse({
    settings, rentals: rentals.data, jobs: jobs.data, drives: drives.data,
    expenses: expenses.data, purchases: purchases.data, allocations: allocations.data, payments: payments.data, reconciliations: reconciliations.data,
  }));
}

/**
 * The signed-in driver's own costs, rental periods and past jobs, for "your rate" and Today. Kept on the
 * phone like the fare sheet (see app/queryClient.ts), so your rate still shows with no signal. Each driver
 * reads only their own rows; the database's row rules keep the rest out.
 */
export function useLedger() {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const query = useQuery({
    queryKey: ["ledger", userId],
    queryFn: () => fetchLedger(userId as string),
    // The driver's day hours count for every date the app works out from here on.
    select: (data: Ledger) => { setWorkHours(data.settings); return data; },
    enabled: userId != null,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
  });
  return { userId, ...query };
}
