import { supabase } from "../../lib/supabase";
import { fareLinkFor, fitForSharing, newFareCode, offlineFareLink, shareTextFor, type PublicFare } from "./publicFare";

export type ShareResult = "shared" | "copied" | "cancelled";

/**
 * One tap: the link is made on the phone, the share sheet opens at once, and the fare is saved alongside.
 * The share carries the fare as text too — price and car — so the rider reads it in the
 * message itself, not just as a link. Safari only opens the share sheet straight from a tap, so nothing
 * is awaited before navigator.share, and the text is built up front for the same reason.
 * With no signal, the link carries the route and price itself instead of a saved code.
 */
export async function shareFare(shared: PublicFare, origin = window.location.origin, minivanLabel?: string | null): Promise<ShareResult> {
  const fare = fitForSharing(shared);
  const online = navigator.onLine;
  const code = newFareCode();
  const url = online ? fareLinkFor(origin, code) : offlineFareLink(origin, fare);
  const text = shareTextFor(fare, minivanLabel);
  const saved = online ? saveFare(code, fare) : Promise.resolve();

  if (navigator.share) {
    const opened = navigator.share({ text, url }).then(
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
  await navigator.clipboard.writeText(text + "\n" + url);
  return "copied";
}

async function saveFare(code: string, fare: PublicFare): Promise<void> {
  const { error } = await supabase.from("shares").insert({ code, public_fare: fare });
  if (error) throw new Error("The link didn’t save: " + error.message);
}
