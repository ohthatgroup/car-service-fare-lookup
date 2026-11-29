import type { Database } from "../../lib/database.types";

type JobInsert = Database["public"]["Tables"]["fl2_jobs"]["Insert"];
type PaymentInsert = Database["public"]["Tables"]["fl2_payments"]["Insert"];

/** A job logged on the phone, with its payment, waiting to reach the ledger. */
export type OutboxEntry = {
  id: string;
  userId: string;
  createdAt: string;
  job: JobInsert & { id: string; source: string; source_key: string };
  payment: (PaymentInsert & { source: string; source_key: string }) | null;
  tries: number;
  lastError?: string;
};

/** How rows reach the database. Each write must be safe to repeat: the same row sent twice is kept once. */
export type OutboxWriter = {
  job: (row: OutboxEntry["job"]) => Promise<void>;
  payment: (row: NonNullable<OutboxEntry["payment"]>) => Promise<void>;
};

const KEY = "fl2-outbox";

export function readOutbox(storage: Storage): OutboxEntry[] {
  try {
    const value = JSON.parse(storage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(value) ? (value as OutboxEntry[]) : [];
  } catch {
    return [];
  }
}

function writeOutbox(storage: Storage, entries: OutboxEntry[]) {
  if (entries.length) storage.setItem(KEY, JSON.stringify(entries));
  else storage.removeItem(KEY);
}

export function enqueue(storage: Storage, entry: OutboxEntry) {
  writeOutbox(storage, [...readOutbox(storage), entry]);
}

/**
 * Sends waiting entries for this user, oldest first, and stops at the first failure so the ledger keeps
 * the order they were logged in. Every row carries a key made on the phone (source_key), and the
 * database keeps one row per key, so an entry that was sent but whose answer was lost is sent again
 * harmlessly. Returns how many are still waiting.
 */
export async function flush(storage: Storage, userId: string, writer: OutboxWriter): Promise<number> {
  for (const entry of readOutbox(storage).filter(item => item.userId === userId)) {
    try {
      await writer.job(entry.job);
      if (entry.payment) await writer.payment(entry.payment);
      writeOutbox(storage, readOutbox(storage).filter(item => item.id !== entry.id));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      writeOutbox(storage, readOutbox(storage).map(item => (item.id === entry.id ? { ...item, tries: item.tries + 1, lastError: message } : item)));
      break;
    }
  }
  return readOutbox(storage).filter(item => item.userId === userId).length;
}
