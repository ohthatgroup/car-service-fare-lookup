import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLedger } from "../ledger";
import { syncDrives } from "./sync";

/**
 * Saves new Aximote drives for the owner whenever the app is open: when it opens, when it comes back to the
 * front, and every few minutes while it's in use. They're saved unclassified, to match later. Draws nothing.
 */
export function DriveSync() {
  const queryClient = useQueryClient();
  const ledger = useLedger();
  const data = ledger.data;
  const userId = ledger.userId;
  useQuery({
    queryKey: ["drive-sync", "new", userId],
    queryFn: async () => {
      if (!data || !userId) return 0;
      const added = await syncDrives(data, userId);
      if (added) await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      return added;
    },
    // Only against a ledger fresh from the server, so a drive saved a moment ago isn't sent twice.
    enabled: !!data && !!userId && !ledger.isFetching && !ledger.isPlaceholderData,
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return null;
}
