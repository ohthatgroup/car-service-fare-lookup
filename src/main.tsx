import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PERSIST_MAX_AGE, persister, queryClient, shouldPersist } from "./app/queryClient";
import { router } from "./app/router";
import "./app/styles.css";

// Installed home-screen apps on iOS get durable storage when asked, so saved prices aren't evicted.
if (window.matchMedia("(display-mode: standalone)").matches) void navigator.storage?.persist?.();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
createRoot(root).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: PERSIST_MAX_AGE, buster: "v1", dehydrateOptions: { shouldDehydrateQuery: shouldPersist } }}
    >
      <RouterProvider router={router} />
    </PersistQueryClientProvider>
  </StrictMode>,
);
