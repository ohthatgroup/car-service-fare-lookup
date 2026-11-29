import { describe, expect, it } from "vitest";
import { enqueue, flush, jobEntry, readOutbox, type OutboxWriter } from "../../src/features/ledger";

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(key: string) { return this.data.get(key) ?? null; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string) { this.data.delete(key); }
  setItem(key: string, value: string) { this.data.set(key, value); }
}

const rental = { id: "r1", starts_on: "2026-11-01", ends_before: "2026-12-01", fixed_cost: 2500, planned_hours: 160, hourly_goal: 40, vehicle_name: null, repayment_required: true };
const log = { userId: "u1", pickup: "Borough Park", destination: "JFK", fare: 85, date: "2026-11-29", paid: true, workingMinutes: null };

describe("jobEntry", () => {
  it("writes a completed job and its payment, keyed by an id made on the phone", () => {
    const entry = jobEntry(log, [rental], "k1", new Date("2026-11-29T17:00:00Z"));
    expect(entry.job).toEqual({
      id: "k1", user_id: "u1", business_date: "2026-11-29", pickup: "Borough Park", destination: "JFK", status: "completed",
      fare: 85, working_minutes: null, review_state: "unverified", rental_id: "r1", rental_hourly_snapshot: 15.63, source: "manual", source_key: "k1",
    });
    expect(entry.payment).toEqual({ user_id: "u1", job_id: "k1", received_on: "2026-11-29", amount: 85, source: "manual", source_key: "k1:paid" });
  });

  it("leaves the payment out when not paid, and marks working time confirmed when given", () => {
    const entry = jobEntry({ ...log, paid: false, workingMinutes: 75 }, [], "k2");
    expect(entry.payment).toBeNull();
    expect(entry.job.review_state).toBe("confirmed");
    expect(entry.job.rental_id).toBeNull();
  });
});

describe("flush", () => {
  const recording = (fail: (table: string, key: string) => boolean = () => false) => {
    const sent: string[] = [];
    const writer: OutboxWriter = {
      job: async row => { if (fail("job", row.source_key)) throw new Error("offline"); sent.push("job " + row.source_key); },
      payment: async row => { if (fail("payment", row.source_key)) throw new Error("offline"); sent.push("payment " + row.source_key); },
    };
    return { sent, writer };
  };

  it("sends the job before its payment, oldest first, and empties the outbox", async () => {
    const storage = new MemoryStorage();
    enqueue(storage, jobEntry(log, [], "a"));
    enqueue(storage, jobEntry({ ...log, paid: false }, [], "b"));
    const { sent, writer } = recording();
    expect(await flush(storage, "u1", writer)).toBe(0);
    expect(sent).toEqual(["job a", "payment a:paid", "job b"]);
    expect(storage.getItem("fl2-outbox")).toBeNull();
  });

  it("keeps an entry that failed, counts the try, and stops so order is kept", async () => {
    const storage = new MemoryStorage();
    enqueue(storage, jobEntry(log, [], "a"));
    enqueue(storage, jobEntry(log, [], "b"));
    const { sent, writer } = recording(table => table === "payment");
    expect(await flush(storage, "u1", writer)).toBe(2);
    expect(sent).toEqual(["job a"]);
    expect(readOutbox(storage)[0]).toMatchObject({ id: "a", tries: 1, lastError: "offline" });

    // Next time the job is sent again (kept once by its key) and the payment goes through.
    const retry = recording();
    expect(await flush(storage, "u1", retry.writer)).toBe(0);
    expect(retry.sent).toEqual(["job a", "payment a:paid", "job b", "payment b:paid"]);
  });

  it("never sends another account's entries", async () => {
    const storage = new MemoryStorage();
    enqueue(storage, jobEntry({ ...log, userId: "someone" }, [], "x"));
    const { sent, writer } = recording();
    expect(await flush(storage, "u1", writer)).toBe(0);
    expect(sent).toEqual([]);
    expect(readOutbox(storage)).toHaveLength(1);
  });
});
