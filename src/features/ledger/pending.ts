import type { OutboxEntry } from "./outbox";
import { withRentalHours } from "./rentalHours";
import type { ExpenseRow, JobRow, Ledger, PaymentRow, PurchaseRow } from "./types";

/**
 * The ledger with what's still waiting on the phone added in, so a toll or a job logged with no signal
 * shows on Today at once. Rows the ledger already has aren't added twice: a job by its phone-made id, any other row by
 * the key it was sent with, for a send that landed though its answer was lost.
 */
export function withPending(ledger: Ledger, entries: readonly OutboxEntry[]): Ledger {
  if (!entries.length) return ledger;
  const jobs: JobRow[] = [...ledger.jobs];
  const payments: PaymentRow[] = [...ledger.payments];
  const expenses: ExpenseRow[] = [...ledger.expenses];
  const purchases: PurchaseRow[] = [...ledger.purchases];
  const has = (rows: { id: string; source_key?: string | null }[], id: string, key?: string | null) =>
    rows.some(row => row.id === id || (!!key && row.source_key === key));
  for (const { writes } of entries) {
    for (const write of writes) {
      const id = "id" in write.row && write.row.id ? write.row.id : "pending:" + write.row.source_key;
      if (write.table === "fl2_jobs" && !has(jobs, id)) {
        const r = write.row;
        jobs.unshift({
          id, business_date: r.business_date, pickup: r.pickup ?? null, destination: r.destination ?? null, customer: r.customer ?? null,
          status: r.status ?? "completed", review_state: r.review_state ?? "unverified", fare: r.fare ?? null,
          working_minutes: r.working_minutes ?? null, waiting_minutes: null, driving_minutes: null, rental_id: r.rental_id ?? null,
          rental_hourly_snapshot: r.rental_hourly_snapshot ?? null, started_at: null, created_at: r.created_at ?? null, drive_ids: null,
        });
      } else if (write.table === "fl2_payments" && !has(payments, id, write.row.source_key)) {
        payments.push({ id, job_id: write.row.job_id, received_on: write.row.received_on ?? null, amount: write.row.amount, source_key: write.row.source_key });
      } else if (write.table === "fl2_expenses" && !has(expenses, id, write.row.source_key)) {
        const r = write.row;
        expenses.push({
          id, job_id: r.job_id ?? null, job_ids: r.job_ids ?? [], business_date: r.business_date, category: r.category,
          amount: r.amount, review_state: r.review_state ?? "unverified", source: r.source, notes: r.notes ?? null, source_key: r.source_key,
        });
      } else if (write.table === "fl2_fuel_purchases" && !has(purchases, id, write.row.source_key)) {
        purchases.push({ id, business_date: write.row.business_date, purchased_at: write.row.purchased_at ?? null, amount: write.row.amount, gallons: write.row.gallons ?? null, source_key: write.row.source_key });
      }
    }
  }
  return withRentalHours({ ...ledger, jobs, payments, expenses, purchases });
}
