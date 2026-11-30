import { QueryClientProvider } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSubscribe } from "@tanstack/react-query-persist-client";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PERSIST_MAX_AGE, persister, queryClient, shouldPersist } from "./app/queryClient";
import { router } from "./app/router";
import { keepAppCurrent } from "./app/updates";
import { startAccount } from "./features/account";
import "./app/styles.css";

// Installed home-screen apps on iOS get durable storage when asked, so saved prices aren't evicted.
if (window.matchMedia("(display-mode: standalone)").matches) void navigator.storage?.persist?.();

const persistOptions = { queryClient, persister, maxAge: PERSIST_MAX_AGE, buster: "v1", dehydrateOptions: { shouldDehydrateQuery: shouldPersist } };

// The saved fare sheet is put back before the first screen draws, so a quote shows at once with no signal.
// Reading it is synchronous local storage, a few milliseconds; a damaged copy is dropped and fetched again.
await persistQueryClientRestore(persistOptions).catch(() => undefined);
persistQueryClientSubscribe(persistOptions);

startAccount();
keepAppCurrent();

// Focus rings show for keyboard use only (see styles.css): remember whether the last input was a touch or a key.
const html = document.documentElement;
html.dataset.input = "pointer";
addEventListener("pointerdown", () => { html.dataset.input = "pointer"; }, { capture: true, passive: true });
addEventListener("keydown", event => { if (event.key === "Tab" || event.key.startsWith("Arrow")) html.dataset.input = "keyboard"; }, { capture: true });

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
