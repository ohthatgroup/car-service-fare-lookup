import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";
import { nyDayRange, type AximoteTrip } from "./drives";

async function token(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const value = data.session?.access_token;
  if (!value) throw new Error("Sign in again to get drives.");
  return value;
}

async function failure(response: Response, fallback: string): Promise<Error> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return new Error(body?.error ?? fallback);
}

/** A New York day's drives from Aximote, through the proxy, with the signed-in driver's own connection. */
export async function fetchTrips(date: string): Promise<AximoteTrip[]> {
  const response = await fetch("/api/aximote?" + new URLSearchParams(nyDayRange(date)).toString(), { headers: { Authorization: "Bearer " + (await token()) }, cache: "no-store" });
  if (!response.ok) throw await failure(response, "Aximote didn’t answer. Try again.");
  return ((await response.json()) as { trips: AximoteTrip[] }).trips;
}

/**
 * Whether the signed-in driver's drives come from Aximote. The owner's always do (the deployment holds
 * their key); another driver's do once they connect their own key in Settings.
 */
export function useAximote(): { connected: boolean; checked: boolean } {
  const account = useAccount();
  const userId = account.status === "signedIn" && !account.owner ? account.userId : null;
  const status = useQuery({
    queryKey: ["aximote-status", userId],
    queryFn: async () => {
      const response = await fetch("/api/aximote?status=1", { headers: { Authorization: "Bearer " + (await token()) }, cache: "no-store" });
      if (!response.ok) throw await failure(response, "Couldn’t check Aximote.");
      return ((await response.json()) as { connected?: boolean }).connected === true;
    },
    enabled: userId != null,
    staleTime: 10 * 60_000,
    retry: false,
  });
  if (account.status === "signedIn" && account.owner) return { connected: true, checked: true };
  return { connected: status.data === true, checked: status.isSuccess };
}

/** Connects or disconnects the signed-in driver's own Aximote key; the key is checked with Aximote first. */
export function useAximoteConnection() {
  const queryClient = useQueryClient();
  const send = async (method: "POST" | "DELETE", body?: object) => {
    const response = await fetch("/api/aximote", {
      method, cache: "no-store",
      headers: { Authorization: "Bearer " + (await token()), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw await failure(response, method === "POST" ? "Couldn’t connect Aximote. Try again." : "Couldn’t disconnect. Try again.");
    await queryClient.invalidateQueries({ queryKey: ["aximote-status"] });
  };
  return {
    connect: (apiKey: string) => send("POST", { apiKey }),
    disconnect: () => send("DELETE"),
  };
}
