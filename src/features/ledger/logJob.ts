import { rentalRecoveryRate } from "../pricing";
import { rentalOn } from "./dates";
import type { OutboxEntry } from "./outbox";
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
};

/**
 * A completed job and, when paid, its payment, as the old app wrote them: source "manual", keyed by an id
 * made on the phone. The rental period that covers the day stamps the job with its hourly car cost.
 */
export function jobEntry(log: JobLog, rentals: readonly RentalRow[], id: string = crypto.randomUUID(), now = new Date()): OutboxEntry {
  const rental = rentalOn(rentals, log.date);
  return {
    id,
    userId: log.userId,
    createdAt: now.toISOString(),
    tries: 0,
    job: {
      id,
      user_id: log.userId,
      business_date: log.date,
      pickup: log.pickup || null,
      destination: log.destination || null,
      status: "completed",
      fare: log.fare,
      working_minutes: log.workingMinutes,
      review_state: log.workingMinutes == null ? "unverified" : "confirmed",
      rental_id: rental?.id ?? null,
      rental_hourly_snapshot: rental ? rentalRecoveryRate(rental) : null,
      source: "manual",
      source_key: id,
    },
    payment: log.paid && log.fare > 0
      ? { user_id: log.userId, job_id: id, received_on: log.date, amount: log.fare, source: "manual", source_key: id + ":paid" }
      : null,
  };
}
