import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";
import { enqueue, flush, readOutbox, type OutboxEntry, type OutboxWriter } from "./outbox";

const listeners = new Set<() => void>();
let snapshot = "";
const notify = () => {
  snapshot = localStorage.getItem("fl2-outbox") ?? "";
  for (const listener of listeners) listener();
};

const options = { onConflict: "user_id,source,source_key", ignoreDuplicates: true };
const writer: OutboxWriter = async write => {
  const { error } = write.table === "fl2_jobs" ? await supabase.from("fl2_jobs").upsert(write.row, options)
    : write.table === "fl2_payments" ? await supabase.from("fl2_payments").upsert(write.row, options)
      : write.table === "fl2_expenses" ? await supabase.from("fl2_expenses").upsert(write.row, options)
        : await supabase.from("fl2_fuel_purchases").upsert(write.row, options);
  if (error) throw new Error(error.message);
};

let running: Promise<void> | null = null;
function send(userId: string, onSent: () => void) {
  running ??= flush(localStorage, userId, writer)
    .then(onSent, () => undefined)
    .finally(() => {
      running = null;
      notify();
    });
  return running;
}

/**
 * Jobs logged on the phone go out at once when there is signal, and otherwise when signal comes back or
 * the app is opened again. Only the signed-in owner's entries are sent.
 */
export function useOutbox() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const userId = account.status === "signedIn" && account.owner ? account.userId : null;
  const raw = useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
  );
  const waiting = userId ? readOutbox(localStorage).filter(entry => entry.userId === userId) : [];
  // A send starts when an entry is added, not when one fails, so a failure waits for signal or the next open.
  const count = raw ? waiting.length : 0;

  useEffect(() => {
    if (!userId) return;
    const sendNow = () => void send(userId, () => void queryClient.invalidateQueries({ queryKey: ["ledger", userId] }));
    sendNow();
    window.addEventListener("online", sendNow);
    return () => window.removeEventListener("online", sendNow);
  }, [userId, queryClient, count]);

  return {
    waiting: waiting.length,
    entries: waiting,
    failed: waiting.find(entry => entry.lastError)?.lastError ?? null,
    add(entry: OutboxEntry) {
      enqueue(localStorage, entry);
      notify();
    },
  };
}

if (typeof window !== "undefined") snapshot = localStorage.getItem("fl2-outbox") ?? "";
