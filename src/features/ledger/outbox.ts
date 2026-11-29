import type { Database } from "../../lib/database.types";

type Tables = Database["public"]["Tables"];
export type OutboxTable = "fl2_jobs" | "fl2_payments" | "fl2_expenses" | "fl2_fuel_purchases";
type Keyed<T> = T & { source: string; source_key: string };
export type OutboxWrite =
  | { table: "fl2_jobs"; row: Keyed<Tables["fl2_jobs"]["Insert"]> & { id: string } }
  | { table: "fl2_payments"; row: Keyed<Tables["fl2_payments"]["Insert"]> }
  | { table: "fl2_expenses"; row: Keyed<Tables["fl2_expenses"]["Insert"]> }
  | { table: "fl2_fuel_purchases"; row: Keyed<Tables["fl2_fuel_purchases"]["Insert"]> };

/** Something logged on the phone, waiting to reach the ledger: one or more rows, sent in order. */
export type OutboxEntry = {
  id: string;
  userId: string;
  createdAt: string;
  writes: OutboxWrite[];
  tries: number;
  lastError?: string;
};

/** How rows reach the database. A write must be safe to repeat: the same row sent twice is kept once. */
export type OutboxWriter = (write: OutboxWrite) => Promise<void>;

const KEY = "fl2-outbox";

/** Entries saved by the first version (a job and its payment) read as writes too. */
function upgrade(entry: OutboxEntry & { job?: OutboxWrite["row"]; payment?: OutboxWrite["row"] | null }): OutboxEntry {
  if (Array.isArray(entry.writes)) return entry;
  const writes = [
    entry.job ? { table: "fl2_jobs", row: entry.job } : null,
    entry.payment ? { table: "fl2_payments", row: entry.payment } : null,
  ].filter(Boolean) as OutboxWrite[];
  return { id: entry.id, userId: entry.userId, createdAt: entry.createdAt, tries: entry.tries, lastError: entry.lastError, writes };
}

export function readOutbox(storage: Storage): OutboxEntry[] {
  try {
    const value = JSON.parse(storage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(value) ? (value as OutboxEntry[]).map(upgrade) : [];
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
 * Sends waiting entries for this user, oldest first, and stops at the first failure so the ledger keeps the
 * order they were logged in. Every row carries a key made on the phone (source_key), and the database keeps
 * one row per key, so an entry that was sent but whose answer was lost is sent again harmlessly.
 * Returns how many are still waiting.
 */
export async function flush(storage: Storage, userId: string, write: OutboxWriter): Promise<number> {
  for (const entry of readOutbox(storage).filter(item => item.userId === userId)) {
    try {
      for (const item of entry.writes) await write(item);
      writeOutbox(storage, readOutbox(storage).filter(item => item.id !== entry.id));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      writeOutbox(storage, readOutbox(storage).map(item => (item.id === entry.id ? { ...item, tries: item.tries + 1, lastError: message } : item)));
      break;
    }
  }
  return readOutbox(storage).filter(item => item.userId === userId).length;
}
