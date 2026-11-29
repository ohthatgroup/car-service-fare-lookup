import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSave } from "@tanstack/react-query-persist-client";
import { expect, test } from "vitest";
import { shouldPersist } from "../../src/app/queryClient";
import catalog from "../fixtures/catalog.json";

function memoryStorage() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
}

test("the saved fare sheet comes back after the app is closed", async () => {
  const storage = memoryStorage();
  const persister = createSyncStoragePersister({ storage, key: "fl2-query-cache", throttleTime: 0 });
  const options = { persister, buster: "v1", maxAge: 30 * 24 * 60 * 60 * 1000, dehydrateOptions: { shouldDehydrateQuery: shouldPersist } };

  const before = new QueryClient();
  await before.prefetchQuery({ queryKey: ["catalog"], queryFn: () => catalog });
  await persistQueryClientSave({ ...options, queryClient: before });
  await new Promise(resolve => setTimeout(resolve, 10));
  console.log(storage.getItem("fl2-query-cache")?.slice(0, 300));

  const after = new QueryClient();
  await persistQueryClientRestore({ ...options, queryClient: after });
  expect(after.getQueryData(["catalog"])).toEqual(catalog);
});
