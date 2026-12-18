import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "../../lib/supabase";
import { isOwner, useAccount } from "../account";

/** An address Google suggests as the driver types; picking it keeps its place id, so Get price drives to that spot. */
export const PlaceSuggestion = z.object({ placeId: z.string(), label: z.string(), main: z.string(), secondary: z.string() });
export type PlaceSuggestion = z.infer<typeof PlaceSuggestion>;

/** Google's suggestions for what the driver typed, on their own key. One typing session per pick keeps them free. */
export async function suggestPlaces(input: string, session: string): Promise<PlaceSuggestion[]> {
  const { data, error } = await supabase.functions.invoke<unknown>("places", { body: { kind: "suggest", input, session } });
  if (error) throw new Error("No suggestions");
  const parsed = z.object({ suggestions: z.array(PlaceSuggestion) }).safeParse(data);
  return parsed.success ? parsed.data.suggestions : [];
}

/** Keeps the picked address with its place id. The label is what the quote shows and asks by. */
export async function pickPlace(suggestion: PlaceSuggestion, session: string): Promise<string> {
  const { error } = await supabase.functions.invoke("places", { body: { kind: "pick", placeId: suggestion.placeId, label: suggestion.label, session } });
  if (error) throw new Error("Couldn’t keep that address. Try again.");
  return suggestion.label;
}

/**
 * The signed-in driver's own Google key: whether one is saved, and Google asks with it on. The owner asks on the
 * app's key until they add their own.
 */
export function useGoogleKey() {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const queryClient = useQueryClient();
  const saved = useQuery({
    queryKey: ["google-key", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("fl2_google_keys").select("user_id").eq("user_id", userId ?? "").maybeSingle();
      if (error) throw new Error(error.message);
      return data != null;
    },
    enabled: userId != null,
    staleTime: 10 * 60_000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["google-key", userId] });
  return {
    checked: userId == null || saved.isSuccess,
    saved: saved.data === true,
    /** Google can be asked: a saved key, or the owner on the app's. */
    usable: userId != null && (saved.data === true || isOwner(userId)),
    /** Checks the key with Google (Places and Routes both on) and keeps it; the error says what's off. */
    connect: async (key: string) => {
      const { error } = await supabase.functions.invoke("places", { body: { kind: "key", key: key.trim() } });
      if (error) {
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error && body.error.endsWith(".") ? body.error : "Google didn’t take this key.");
      }
      await refresh();
    },
    disconnect: async () => {
      const { error } = await supabase.from("fl2_google_keys").delete().eq("user_id", userId ?? "");
      if (error) throw new Error("Couldn’t remove the key. Try again.");
      await refresh();
    },
  };
}

/** A place the app keeps by Google's id: a fare-sheet place's pin, or an address picked from Google. */
export const KeptPlace = z.object({ key: z.string(), label: z.string(), address: z.string().nullable(), kind: z.enum(["sheet", "picked"]) });
export type KeptPlace = z.infer<typeof KeptPlace>;

/** For the owner: every kept place, read without asking Google; forget drops a picked address that leads to the wrong spot. */
export function useKeptPlaces() {
  const account = useAccount();
  const owner = account.status === "signedIn" && isOwner(account.userId);
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["kept-places"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<unknown>("places", { body: { kind: "list" } });
      if (error) throw new Error("Couldn’t load addresses");
      const parsed = z.object({ places: z.array(KeptPlace) }).safeParse(data);
      return parsed.success ? parsed.data.places : [];
    },
    enabled: owner,
    staleTime: 5 * 60_000,
  });
  return {
    places: list.data ?? [],
    forget: async (key: string) => {
      const { error } = await supabase.functions.invoke("places", { body: { kind: "forget", key } });
      if (error) throw new Error("Couldn’t remove it. Try again.");
      await queryClient.invalidateQueries({ queryKey: ["kept-places"] });
    },
  };
}
