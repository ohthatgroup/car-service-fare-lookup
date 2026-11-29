import { useQuery } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";
import { Ledger } from "./types";

export async function fetchLedger(userId: string): Promise<Ledger> {
  const [config, rentals, jobs, drives] = await Promise.all([
    supabase.from("calc_configs").select("config").eq("user_id", userId).maybeSingle(),
    supabase.from("fl2_rentals").select("id,starts_on,ends_before,fixed_cost,planned_hours,hourly_goal,vehicle_name,repayment_required")
      .eq("user_id", userId).order("starts_on"),
    supabase.from("fl2_jobs").select("id,business_date,pickup,destination,status,review_state,fare,working_minutes,drive_ids")
      .eq("user_id", userId).order("business_date", { ascending: false }).limit(500),
    supabase.from("fl2_segments").select("id,job_id,category,source,source_key,distance_mi,duration_minutes")
      .eq("user_id", userId).order("business_date", { ascending: false }).limit(1000),
  ]);
  const error = config.error ?? rentals.error ?? jobs.error ?? drives.error;
  if (error) throw new Error("Couldn’t load your ledger: " + error.message);
  return Ledger.parse({ settings: config.data?.config ?? {}, rentals: rentals.data, jobs: jobs.data, drives: drives.data });
}

/**
 * The owner's costs, rental periods and past jobs, for "your rate". Kept on the phone like the fare
 * sheet (see app/queryClient.ts), so your rate still shows with no signal. Nobody else loads it.
 */
export function useLedger() {
  const account = useAccount();
  const userId = account.status === "signedIn" && account.owner ? account.userId : null;
  const query = useQuery({
    queryKey: ["ledger", userId],
    queryFn: () => fetchLedger(userId as string),
    enabled: userId != null,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 24 * 60 * 60 * 1000,
    networkMode: "offlineFirst",
  });
  return { userId, ...query };
}
