import type { DeliveryOp } from "./store";

/** A change made on the phone, kept until the database has it. */
export type DeliveryEntry = { id: string; userId: string; op: DeliveryOp; tries: number; lastError?: string };

const KEY = "fl2-delivery-outbox";

export function readQueue(storage: Storage): DeliveryEntry[] {
  try {
    const value = JSON.parse(storage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(value) ? (value as DeliveryEntry[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(storage: Storage, entries: DeliveryEntry[]) {
  if (entries.length) storage.setItem(KEY, JSON.stringify(entries));
  else storage.removeItem(KEY);
}

export function push(storage: Storage, entry: DeliveryEntry) {
  writeQueue(storage, [...readQueue(storage), entry]);
}

/**
 * Sends this driver's waiting changes, oldest first, and stops at the first that fails so they reach the database
 * in the order they were made. Each change is safe to repeat. Returns how many are still waiting.
 */
export async function flushQueue(storage: Storage, userId: string, send: (op: DeliveryOp) => Promise<void>): Promise<number> {
  for (const entry of readQueue(storage).filter(item => item.userId === userId)) {
    try {
      await send(entry.op);
      writeQueue(storage, readQueue(storage).filter(item => item.id !== entry.id));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      writeQueue(storage, readQueue(storage).map(item => (item.id === entry.id ? { ...item, tries: item.tries + 1, lastError: message } : item)));
      break;
    }
  }
  return readQueue(storage).filter(item => item.userId === userId).length;
}
