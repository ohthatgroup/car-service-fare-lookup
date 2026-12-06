import { rentalRecoveryRate } from "../pricing";
import { rentalOn } from "./dates";
import type { OutboxEntry, OutboxWrite } from "./outbox";
import type { RentalRow } from "./types";

export type JobLog = {
  userId: string;
  pickup: string;
  destination: string;
  fare: number;
  date: string;
  /** The fare was received on the job date (the usual case: paid at the ride). */
  paid: boolean;
  workingMinutes: number | null;
  /** Who the ride was for, as saved: see savedCustomer. */
  customer?: string | null;
};

const entry = (userId: string, id: string, now: Date, writes: OutboxWrite[]): OutboxEntry =>
  ({ id, userId, createdAt: now.toISOString(), tries: 0, writes });

/**
 * A completed job and, when paid, its payment, as the old app wrote them: source "manual", keyed by an id
 * made on the phone. The rental period that covers the day stamps the job with its hourly car cost. The job
 * keeps the time it was logged on the phone, not the time it reached the server, so drives match it after a
 * stretch with no signal.
 */
export function jobEntry(log: JobLog, rentals: readonly RentalRow[], id: string = crypto.randomUUID(), now = new Date()): OutboxEntry {
  const rental = rentalOn(rentals, log.date);
  const writes: OutboxWrite[] = [{
    table: "fl2_jobs",
    row: {
      id, user_id: log.userId, business_date: log.date, pickup: log.pickup || null, destination: log.destination || null,
      status: "completed", fare: log.fare, working_minutes: log.workingMinutes, customer: log.customer || null,
      review_state: log.workingMinutes == null ? "unverified" : "confirmed",
      rental_id: rental?.id ?? null, rental_hourly_snapshot: rental ? rentalRecoveryRate(rental) : null,
      source: "manual", source_key: id, created_at: now.toISOString(),
    },
  }];
  if (log.paid && log.fare > 0) {
    writes.push({ table: "fl2_payments", row: { user_id: log.userId, job_id: id, received_on: log.date, amount: log.fare, source: "manual", source_key: id + ":paid" } });
  }
  return entry(log.userId, id, now, writes);
}

/** A toll or parking, linked to the jobs it was for (one job also fills job_id, as before). */
export function costEntry(log: { userId: string; date: string; category: "toll" | "parking"; amount: number; jobIds: string[] }, id: string = crypto.randomUUID(), now = new Date()): OutboxEntry {
  return entry(log.userId, id, now, [{
    table: "fl2_expenses",
    row: {
      user_id: log.userId, business_date: log.date, category: log.category, amount: log.amount,
      job_id: log.jobIds.length === 1 ? (log.jobIds[0] ?? null) : null, job_ids: log.jobIds,
      review_state: "confirmed", source: "manual", source_key: id,
    },
  }]);
}

/** A gas receipt. */
export function gasEntry(log: { userId: string; date: string; amount: number; gallons: number | null }, id: string = crypto.randomUUID(), now = new Date()): OutboxEntry {
  return entry(log.userId, id, now, [{
    table: "fl2_fuel_purchases",
    row: { user_id: log.userId, business_date: log.date, amount: log.amount, gallons: log.gallons, source: "manual", source_key: id },
  }]);
}

/** Money received for a job. */
export function paymentEntry(log: { userId: string; jobId: string; date: string; amount: number }, id: string = crypto.randomUUID(), now = new Date()): OutboxEntry {
  return entry(log.userId, id, now, [{
    table: "fl2_payments",
    row: { user_id: log.userId, job_id: log.jobId, received_on: log.date, amount: log.amount, source: "manual", source_key: id },
  }]);
}

/** A payment toward a rental: an expense with source rental_payment and the rental's id in notes, as before. */
export function rentalPaymentEntry(log: { userId: string; rentalId: string; date: string; amount: number }, id: string = crypto.randomUUID(), now = new Date()): OutboxEntry {
  return entry(log.userId, id, now, [{
    table: "fl2_expenses",
    row: {
      user_id: log.userId, business_date: log.date, category: "other", amount: log.amount,
      review_state: "confirmed", source: "rental_payment", source_key: id, notes: log.rentalId,
    },
  }]);
}
