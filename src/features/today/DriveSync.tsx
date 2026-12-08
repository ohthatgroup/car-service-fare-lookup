import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { useLedger } from "../ledger";
import { useAximote } from "./aximote";
import { syncDrives } from "./sync";

/**
 * Saves new Aximote drives for a driver with Aximote connected whenever the app is open: when it opens, when it comes back to the
 * front, and every quarter hour while it's on screen. They're saved unclassified, to match later. Draws nothing.
 */
const syncKey = (userId: string | null | undefined) => ["drive-sync", "new", userId] as const;

/** Why the last drive sync failed, or null, with a way to try again now. */
export function useDriveSyncProblem(userId: string | null | undefined) {
  const queryClient = useQueryClient();
  const problem = useSyncExternalStore(
    listener => queryClient.getQueryCache().subscribe(listener),
    () => {
      const state = queryClient.getQueryState(syncKey(userId));
      return state?.status === "error" && state.fetchStatus === "idle" ? (state.error instanceof Error ? state.error.message : "Drives didn’t sync.") : null;
    },
  );
  return { problem, retry: () => void queryClient.refetchQueries({ queryKey: syncKey(userId) }) };
}

export function DriveSync() {
  const queryClient = useQueryClient();
  const ledger = useLedger();
  const data = ledger.data;
  const userId = ledger.userId;
  const aximote = useAximote();
  useQuery({
    queryKey: syncKey(userId),
    queryFn: async () => {
      if (!data || !userId) return 0;
      const added = await syncDrives(data, userId);
      if (added) await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      return added;
    },
    // Only against a ledger fresh from the server, so a drive saved a moment ago isn't sent twice.
    enabled: aximote.connected && !!data && !!userId && !ledger.isFetching && !ledger.isPlaceholderData,
    staleTime: 2 * 60_000,
    refetchInterval: 15 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return null;
}
