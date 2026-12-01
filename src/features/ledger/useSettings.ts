import { useQueryClient } from "@tanstack/react-query";
import type { HiddenEdits } from "../fares";
import { saveSettings, type SaveResult } from "./deviceSettings";
import { settingsApi, useLedger } from "./query";
import { CalcSettings, type Ledger } from "./types";

/** Saves the owner's settings and shows the change at once, sent or not. */
export function useSaveSettings() {
  const ledger = useLedger();
  const queryClient = useQueryClient();
  return async (patch: Record<string, unknown> & { aliasEdits?: Record<string, string | null>; hiddenEdits?: HiddenEdits }): Promise<SaveResult> => {
    const userId = ledger.userId;
    if (!userId || !ledger.data) throw new Error("Sign in again to change settings.");
    const result = await saveSettings(userId, patch, ledger.data.settings as Record<string, unknown>, localStorage, settingsApi(userId));
    queryClient.setQueryData<Ledger>(["ledger", userId], data => (data ? { ...data, settings: CalcSettings.parse(result.config) } : data));
    return result;
  };
}
