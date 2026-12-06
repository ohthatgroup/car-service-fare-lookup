import { describe, expect, it } from "vitest";
import { costEntry, enqueue, flush, gasEntry, jobEntry, paymentEntry, readOutbox, rentalPaymentEntry, type OutboxWriter } from "../../src/features/ledger";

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
const rows = (entry: ReturnType<typeof jobEntry>) => entry.writes.map(write => [write.table, write.row]);

describe("entries", () => {
  it("writes a completed job and its payment, keyed by an id made on the phone", () => {
    expect(rows(jobEntry(log, [rental], "k1", new Date("2026-11-29T17:00:00Z")))).toEqual([
      ["fl2_jobs", {
        id: "k1", user_id: "u1", business_date: "2026-11-29", pickup: "Borough Park", destination: "JFK", status: "completed",
        fare: 85, working_minutes: null, customer: null, review_state: "unverified", rental_id: "r1", rental_hourly_snapshot: 15.63, source: "manual", source_key: "k1",
        created_at: "2026-11-29T17:00:00.000Z",
      }],
      ["fl2_payments", { user_id: "u1", job_id: "k1", received_on: "2026-11-29", amount: 85, source: "manual", source_key: "k1:paid" }],
    ]);
  });

  it("keeps who the ride was for", () => {
    expect(jobEntry({ ...log, customer: "David Cohen" }, [], "k3").writes[0]?.row).toMatchObject({ customer: "David Cohen" });
  });

  it("leaves the payment out when not paid, and marks working time confirmed when given", () => {
    const entry = jobEntry({ ...log, paid: false, workingMinutes: 75 }, [], "k2");
    expect(entry.writes.map(write => write.table)).toEqual(["fl2_jobs"]);
    expect(entry.writes[0]?.row).toMatchObject({ review_state: "confirmed", rental_id: null });
  });

  it("writes tolls, gas, payments and rental payments as the old app did", () => {
    expect(rows(costEntry({ userId: "u1", date: "2026-11-29", category: "toll", amount: 6.94, jobIds: ["j1"] }, "c1"))).toEqual([["fl2_expenses", {
      user_id: "u1", business_date: "2026-11-29", category: "toll", amount: 6.94, job_id: "j1", job_ids: ["j1"], review_state: "confirmed", source: "manual", source_key: "c1",
    }]]);
    expect(costEntry({ userId: "u1", date: "2026-11-29", category: "parking", amount: 10, jobIds: ["j1", "j2"] }, "c2").writes[0]?.row).toMatchObject({ job_id: null, job_ids: ["j1", "j2"] });
    expect(rows(gasEntry({ userId: "u1", date: "2026-11-29", amount: 52.1, gallons: 14.2 }, "g1"))).toEqual([["fl2_fuel_purchases", {
      user_id: "u1", business_date: "2026-11-29", amount: 52.1, gallons: 14.2, source: "manual", source_key: "g1",
    }]]);
    expect(rows(paymentEntry({ userId: "u1", jobId: "j1", date: "2026-11-29", amount: 20 }, "p1"))).toEqual([["fl2_payments", {
      user_id: "u1", job_id: "j1", received_on: "2026-11-29", amount: 20, source: "manual", source_key: "p1",
    }]]);
    expect(rows(rentalPaymentEntry({ userId: "u1", rentalId: "r1", date: "2026-11-29", amount: 300 }, "r"))).toEqual([["fl2_expenses", {
      user_id: "u1", business_date: "2026-11-29", category: "other", amount: 300, review_state: "confirmed", source: "rental_payment", source_key: "r", notes: "r1",
    }]]);
  });
});

describe("flush", () => {
  const recording = (fail: (table: string) => boolean = () => false) => {
    const sent: string[] = [];
    const writer: OutboxWriter = async write => {
      if (fail(write.table)) throw new Error("offline");
      sent.push(write.table + " " + write.row.source_key);
    };
    return { sent, writer };
  };

  it("sends rows in order, oldest entry first, and empties the outbox", async () => {
    const storage = new MemoryStorage();
    enqueue(storage, jobEntry(log, [], "a"));
    enqueue(storage, jobEntry({ ...log, paid: false }, [], "b"));
    const { sent, writer } = recording();
    expect(await flush(storage, "u1", writer)).toBe(0);
    expect(sent).toEqual(["fl2_jobs a", "fl2_payments a:paid", "fl2_jobs b"]);
    expect(storage.getItem("fl2-outbox")).toBeNull();
  });

  it("keeps an entry that failed, counts the try, and stops so order is kept", async () => {
    const storage = new MemoryStorage();
    enqueue(storage, jobEntry(log, [], "a"));
    enqueue(storage, jobEntry(log, [], "b"));
    const { sent, writer } = recording(table => table === "fl2_payments");
    expect(await flush(storage, "u1", writer)).toBe(2);
    expect(sent).toEqual(["fl2_jobs a"]);
    expect(readOutbox(storage)[0]).toMatchObject({ id: "a", tries: 1, lastError: "offline" });

    const retry = recording();
    expect(await flush(storage, "u1", retry.writer)).toBe(0);
    expect(retry.sent).toEqual(["fl2_jobs a", "fl2_payments a:paid", "fl2_jobs b", "fl2_payments b:paid"]);
  });

  it("never sends another account's entries", async () => {
    const storage = new MemoryStorage();
    enqueue(storage, jobEntry({ ...log, userId: "someone" }, [], "x"));
    const { sent, writer } = recording();
    expect(await flush(storage, "u1", writer)).toBe(0);
    expect(sent).toEqual([]);
    expect(readOutbox(storage)).toHaveLength(1);
  });

  it("reads entries saved by the first version, a job with its payment", async () => {
    const storage = new MemoryStorage();
    storage.setItem("fl2-outbox", JSON.stringify([{ id: "old", userId: "u1", createdAt: "", tries: 0,
      job: { id: "old", user_id: "u1", business_date: "2026-11-29", source: "manual", source_key: "old" },
      payment: { user_id: "u1", job_id: "old", amount: 5, source: "manual", source_key: "old:paid" } }]));
    const { sent, writer } = recording();
    await flush(storage, "u1", writer);
    expect(sent).toEqual(["fl2_jobs old", "fl2_payments old:paid"]);
  });
});
