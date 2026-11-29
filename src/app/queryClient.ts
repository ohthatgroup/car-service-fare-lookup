import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: true } },
});

/** Only the fare sheet is kept on the phone; private data is added to this in a later step. */
export const persister = createSyncStoragePersister({
  storage: typeof window === "undefined" ? undefined : window.localStorage,
  key: "fl2-query-cache",
});
export const PERSIST_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
export const shouldPersist = (query: { queryKey: readonly unknown[]; state: { status: string } }) =>
  query.queryKey[0] === "catalog" && query.state.status === "success";
