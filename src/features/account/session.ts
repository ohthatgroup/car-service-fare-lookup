import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { supabase } from "../../lib/supabase";
import { isOwner } from "./owner";

export type Account =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "signedIn"; userId: string; email: string; owner: boolean };

let current: Account = { status: "loading" };
const listeners = new Set<() => void>();

function set(session: Session | null) {
  const user = session?.user;
  const next: Account = user
    ? { status: "signedIn", userId: user.id, email: user.email ?? "", owner: isOwner(user.id) }
    : { status: "signedOut" };
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  for (const listener of listeners) listener();
}

let started = false;
/** Reads the saved session (local storage, no network) and follows sign-in and sign-out from then on. */
export function startAccount() {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((_event, session) => set(session));
  void importLegacySession().finally(() => supabase.auth.getSession().then(({ data }) => set(data.session), () => set(null)));
}

export function useAccount(): Account {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** Google sign-in comes back to the same quote: the route and options live in the address. */
export function signIn() {
  const back = location.origin + location.pathname + location.search;
  return supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back } });
}

export function signOut() {
  return supabase.auth.signOut({ scope: "local" });
}

const LEGACY_SESSION = "fl_calc_session";
const LEGACY_IMPORTED = "fl2_legacy_session_imported";

/**
 * The old app kept its own Google session under fl_calc_session. On the first start of the new app on the
 * same address, that session is handed to Supabase once, so the driver isn't asked to sign in again.
 * A token that no longer works is ignored; the sign-in button still works.
 */
export async function importLegacySession(storage: Storage = localStorage) {
  try {
    if (storage.getItem(LEGACY_IMPORTED)) return;
    const { data } = await supabase.auth.getSession();
    if (data.session) return;
    const saved = JSON.parse(storage.getItem(LEGACY_SESSION) ?? "null") as { access_token?: unknown; refresh_token?: unknown } | null;
    if (typeof saved?.access_token !== "string" || typeof saved.refresh_token !== "string") return;
    storage.setItem(LEGACY_IMPORTED, "1");
    await supabase.auth.setSession({ access_token: saved.access_token, refresh_token: saved.refresh_token });
  } catch {
    // No saved session, or it expired: the driver signs in again from About.
  }
}
