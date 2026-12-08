import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: true } },
});

/** The fare sheet, and for a signed-in driver their own ledger and delivery runs, are kept on the phone for use with no signal. */
export const persister = createSyncStoragePersister({
  storage: typeof window === "undefined" ? undefined : window.localStorage,
  key: "fl2-query-cache",
  // Save the fare sheet almost at once (the default waits a second), so a phone
  // that closes the app right after it loads still has prices with no signal.
  throttleTime: 100,
});
export const PERSIST_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
export const shouldPersist = (query: { queryKey: readonly unknown[]; state: { status: string } }) =>
  (query.queryKey[0] === "catalog" || query.queryKey[0] === "zmanim" || ((query.queryKey[0] === "ledger" || query.queryKey[0] === "deliveries") && query.queryKey[1] != null)) && query.state.status === "success";
