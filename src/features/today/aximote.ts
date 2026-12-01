import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";
import type { DriveRow } from "../ledger";
import { nyDayRange, type AximoteTrip } from "./drives";
import { parseTrack, tripIdOf, type LngLat } from "./route";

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

/** One drive's route as Aximote recorded it, from its GPX export, with the signed-in driver's own connection. */
export async function fetchRoute(tripId: string): Promise<LngLat[]> {
  const response = await fetch("/api/aximote?" + new URLSearchParams({ format: "gpx", tripId }).toString(), { headers: { Authorization: "Bearer " + (await token()) }, cache: "no-store" });
  if (!response.ok) throw await failure(response, "The route didn’t load.");
  return parseTrack(await response.text());
}

/** A saved drive's route, for drives whose Aximote trip is known. Routes don't change, so each loads once. */
export function useRoute(drive: Pick<DriveRow, "source" | "source_key">, userId: string) {
  const tripId = tripIdOf(drive);
  return useQuery({
    queryKey: ["drive-route", userId, tripId],
    queryFn: () => fetchRoute(tripId ?? ""),
    enabled: tripId != null,
    staleTime: Infinity,
    retry: 1,
  });
}

/**
 * Whether the signed-in driver's drives come from Aximote (connected), and whether that's with a key they
 * saved in Settings (saved). Until the owner saves theirs, the owner's drives come with the deployment's key.
 */
export function useAximote(): { connected: boolean; saved: boolean; checked: boolean } {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const status = useQuery({
    queryKey: ["aximote-status", userId],
    queryFn: async () => {
      const response = await fetch("/api/aximote?status=1", { headers: { Authorization: "Bearer " + (await token()) }, cache: "no-store" });
      if (!response.ok) throw await failure(response, "Couldn’t check Aximote.");
      const body = (await response.json()) as { connected?: boolean; saved?: boolean };
      return { connected: body.connected === true, saved: body.saved === true };
    },
    enabled: userId != null,
    staleTime: 10 * 60_000,
    retry: 1,
  });
  return { connected: status.data?.connected === true, saved: status.data?.saved === true, checked: status.isSuccess };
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
