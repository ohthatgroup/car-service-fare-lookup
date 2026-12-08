import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { useAccount } from "../account";
import { enqueue, flush, readOutbox, type OutboxEntry } from "./outbox";
import { writeRow } from "./write";

const listeners = new Set<() => void>();
let snapshot = "";
const notify = () => {
  snapshot = localStorage.getItem("fl2-outbox") ?? "";
  for (const listener of listeners) listener();
};

let running: Promise<void> | null = null;
function send(userId: string, onSent: () => void) {
  running ??= flush(localStorage, userId, writeRow)
    .then(onSent, () => undefined)
    .finally(() => {
      running = null;
      notify();
    });
  return running;
}

/**
 * Jobs logged on the phone go out at once when there is signal, and otherwise when signal comes back or
 * the app is opened again. Only the signed-in driver's own entries are sent.
 */
export function useOutbox() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const userId = account.status === "signedIn" ? account.userId : null;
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
    /** Sends what's waiting now, rather than when signal comes back or the app is next opened. */
    retry() {
      if (userId) void send(userId, () => void queryClient.invalidateQueries({ queryKey: ["ledger", userId] }));
    },
    add(entry: OutboxEntry) {
      enqueue(localStorage, entry);
      notify();
    },
  };
}

if (typeof window !== "undefined") snapshot = localStorage.getItem("fl2-outbox") ?? "";
