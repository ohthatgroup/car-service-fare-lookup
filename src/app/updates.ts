import { busy } from "./busy";

/** How often an app left open in the foreground looks for a new version. */
const CHECK_EVERY = 60 * 60 * 1000;
/** Coming back to the app looks again, but not more than once a minute. */
const MIN_GAP = 60 * 1000;
/** While the driver is mid-task, a new version waits and looks again this often. */
const RETRY = 2 * 1000;

/**
 * Keeps an open copy of the app on the newest version. It looks for one each time the app comes back to the
 * front (and hourly while open). The new version installs in the background (the whole app is already in
 * memory, so nothing breaks meanwhile), and the page reloads quietly once no sheet is open and no field is
 * being typed in. Nothing is shown; prices, the day and the signed-in owner stay in local storage.
 */
export function keepAppCurrent(): void {
  const workers = navigator.serviceWorker;
  if (!workers) return;
  let ready = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let lastCheck = 0;

  const reloadWhenFree = () => {
    clearTimeout(retry);
    if (!ready) return;
    if (busy()) {
      retry = setTimeout(reloadWhenFree, RETRY);
      return;
    }
    ready = false;
    window.location.reload();
  };

  // The first install takes over a page that has nothing to update; only a later version needs the reload.
  let controlled = !!workers.controller;
  workers.addEventListener("controllerchange", () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    ready = true;
    reloadWhenFree();
  });

  const register = () => {
    workers.register("/sw.js", { scope: "/" }).then(registration => {
      const check = () => {
        if (Date.now() - lastCheck < MIN_GAP || !navigator.onLine) return;
        lastCheck = Date.now();
        registration.update().catch(() => undefined);
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      setInterval(() => {
        if (document.visibilityState === "visible") check();
      }, CHECK_EVERY);
    }, () => undefined);
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
