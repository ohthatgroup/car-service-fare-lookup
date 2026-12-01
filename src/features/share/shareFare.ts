import { supabase } from "../../lib/supabase";
import { fareLinkFor, fitForSharing, newFareCode, offlineFareLink, type PublicFare } from "./publicFare";

export type ShareResult = "shared" | "copied" | "cancelled";

/**
 * One tap: the link is made on the phone, the share sheet opens at once, and the fare is saved alongside.
 * Safari only opens the share sheet straight from a tap, so nothing is awaited before navigator.share.
 * With no signal, the link carries the route and price itself instead of a saved code.
 */
export async function shareFare(shared: PublicFare, origin = window.location.origin): Promise<ShareResult> {
  const fare = fitForSharing(shared);
  const online = navigator.onLine;
  const code = newFareCode();
  const url = online ? fareLinkFor(origin, code) : offlineFareLink(origin, fare);
  const saved = online ? saveFare(code, fare) : Promise.resolve();

  if (navigator.share) {
    const opened = navigator.share({ url }).then(
      () => "shared" as const,
      (error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelled" as const;
        throw error;
      },
    );
    const [result] = await Promise.all([opened, saved]);
    return result;
  }
  await saved;
  await navigator.clipboard.writeText(url);
  return "copied";
}

async function saveFare(code: string, fare: PublicFare): Promise<void> {
  const { error } = await supabase.from("shares").insert({ code, public_fare: fare });
  if (error) throw new Error("The link didn’t save: " + error.message);
}
