import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";

export type RunLink = { code: string; title: string; created_at: string };

/** The signed-in driver's delivery run links, newest first. */
export function useRunLinks() {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  return useQuery({
    queryKey: ["run-links", userId],
    enabled: !!userId,
    queryFn: async (): Promise<RunLink[]> => {
      const { data, error } = await supabase.from("fl2_delivery_links").select("code, created_at, run:fl2_delivery_runs(name, run_date)").order("created_at", { ascending: false });
      if (error) throw new Error("Couldn’t load your run links.");
      return data.map(row => {
        const run = Array.isArray(row.run) ? row.run[0] : row.run;
        const day = run?.run_date ? new Date(run.run_date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
        return { code: row.code, created_at: row.created_at, title: [run?.name ?? "Run", day].filter(Boolean).join(" · ") };
      });
    },
  });
}

export const runLinkFor = (origin: string, code: string) => origin + "/run/" + code;

/** Turning a run link off, then the list again. Sharing the run later makes a new link. */
export function useTurnOffRunLink() {
  const client = useQueryClient();
  return async (code: string) => {
    const { error } = await supabase.from("fl2_delivery_links").delete().eq("code", code);
    if (error) throw new Error("The link didn’t turn off. Try again.");
    await client.invalidateQueries({ queryKey: ["run-links"] });
    await client.invalidateQueries({ queryKey: ["run-link", code] });
  };
}
