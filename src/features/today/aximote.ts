import { supabase } from "../../lib/supabase";
import { nyDayRange, type AximoteTrip } from "./drives";

/** A New York day's drives from Aximote, through the owner-only proxy. */
export async function fetchTrips(date: string): Promise<AximoteTrip[]> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in again to get drives.");
  const response = await fetch("/api/aximote?" + new URLSearchParams(nyDayRange(date)).toString(), { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? (response.status === 403 ? "Drives are only for the owner's account." : "Aximote didn’t answer. Try again."));
  }
  return ((await response.json()) as { trips: AximoteTrip[] }).trips;
}
