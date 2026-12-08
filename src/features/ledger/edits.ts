import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { rentalRecoveryRate } from "../pricing";
import { rentalOn } from "./dates";
import type { OutboxEntry } from "./outbox";
import type { ExpenseRow, JobRow, RentalRow } from "./types";
import { writeRow } from "./write";

// Changes to what's already in the ledger. Unlike new entries these need signal: they change rows the
// server already has, and the server refuses a change to a row that changed under it.

export type Actuals = { fare: number; driving: number; waiting: number; driveIds: string[]; paid: boolean };

/** The old app's "Add actuals" call: fare, driving and waiting time, linked drives, and a payment when paid now. */
export function actualsArgs(job: JobRow, actuals: Actuals, rentals: readonly RentalRow[], today: string) {
  const rental = rentalOn(rentals, job.business_date);
  return {
    p_job: job.id,
    p_fare: actuals.fare,
    p_driving: Math.round(actuals.driving * 1000) / 1000,
    p_waiting: Math.round(actuals.waiting * 1000) / 1000,
    p_drives: actuals.driveIds,
    p_paid_on: actuals.paid && actuals.fare > 0 ? today : null,
    p_rate: job.rental_hourly_snapshot ?? (rental ? rentalRecoveryRate(rental) : null),
    p_rental: job.rental_id ?? rental?.id ?? null,
    p_expected_status: job.status,
  };
}

/** Day costs entered by hand, one of each kind a day, as the old app kept them. Gas used replaces the estimate. */
export const DAY_COST = { fuel: "manual_day_fuel", other: "manual_day_other" } as const;
export type DayCost = keyof typeof DAY_COST;

export function dayCostRow(userId: string, date: string, kind: DayCost, amount: number) {
  return { user_id: userId, business_date: date, category: "other", amount, review_state: "confirmed", source: DAY_COST[kind], source_key: date };
}

export type DriveChange = {
  category: string; job_id: string | null;
  origin?: string | null; destination?: string | null; distance_mi?: number | null; duration_minutes?: number | null;
  started_at?: string | null; ended_at?: string | null;
  /** The calendar date the database keeps a timed drive on; Today shows it on its work day. */
  business_date?: string;
};

const fail = (error: { message: string; code?: string } | null) => {
  if (!error) return;
  if (/fetch|network/i.test(error.message)) throw new Error("No signal. Try again.");
  // Gas receipts already split across drives can't be removed without the split.
  if (error.code === "23503") throw new Error("Gas is already split across this. It can't be removed.");
  throw new Error(error.message);
};

export const edits = {
  /** A new entry, such as a job, sent now rather than queued, for a change that needs it on the server first. Safe to repeat. */
  async addNow(entry: OutboxEntry) {
    for (const write of entry.writes) {
      try {
        await writeRow(write);
      } catch (error) {
        fail({ message: error instanceof Error ? error.message : String(error) });
      }
    }
  },
  async saveActuals(job: JobRow, actuals: Actuals, rentals: readonly RentalRow[], today: string) {
    const { error } = await supabase.rpc("fl2_save_actuals", actualsArgs(job, actuals, rentals, today) as never);
    fail(error);
  },
  /** Who the ride was for; null for no one. */
  async setCustomer(job: JobRow, userId: string, customer: string | null) {
    const { error } = await supabase.from("fl2_jobs").update({ customer }).eq("id", job.id).eq("user_id", userId);
    fail(error);
  },
  /** A job logged by mistake: it's marked cancelled, as the old app did, and the payment logged with it goes. */
  async removeJob(job: JobRow, userId: string) {
    const { data, error } = await supabase.from("fl2_jobs").update({ status: "cancelled" })
      .eq("id", job.id).eq("user_id", userId).eq("status", job.status).select("id");
    fail(error);
    if (!data?.length) throw new Error("This job changed. Pull down to refresh.");
    const payments = await supabase.from("fl2_payments").delete().eq("user_id", userId).eq("job_id", job.id);
    fail(payments.error);
    // Its drives and costs stay, back on their own day: drives to match again, costs counted by their date.
    const drives = await supabase.from("fl2_segments").update({ job_id: null, category: "unclassified" })
      .eq("user_id", userId).eq("job_id", job.id).neq("category", "personal");
    fail(drives.error);
    const linked = await supabase.from("fl2_expenses").select("id, job_id, job_ids").eq("user_id", userId)
      .or(`job_id.eq.${job.id},job_ids.cs.{${job.id}}`);
    fail(linked.error);
    for (const row of (linked.data ?? []).filter(row => row.job_id === job.id || (row.job_ids ?? []).includes(job.id))) {
      const kept = (row.job_ids ?? []).filter(id => id !== job.id);
      const { error } = await supabase.from("fl2_expenses").update({ job_id: kept.length === 1 ? (kept[0] ?? null) : null, job_ids: kept })
        .eq("id", row.id).eq("user_id", userId);
      fail(error);
    }
  },
  async updatePayment(id: string, userId: string, change: { amount: number; received_on: string }) {
    const { error } = await supabase.from("fl2_payments").update(change).eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async removePayment(id: string, userId: string) {
    const { error } = await supabase.from("fl2_payments").delete().eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async updateExpense(row: ExpenseRow, userId: string, change: { amount: number; jobIds?: string[]; date?: string }) {
    const linked = change.jobIds ? { job_id: change.jobIds.length === 1 ? (change.jobIds[0] ?? null) : null, job_ids: change.jobIds } : {};
    const { error } = await supabase.from("fl2_expenses").update({ amount: change.amount, ...linked, ...(change.date ? { business_date: change.date } : {}) })
      .eq("id", row.id).eq("user_id", userId);
    fail(error);
  },
  /** Closes the day: one row a day, replaced on a second close. */
  async closeDay(row: { user_id: string; business_date: string; state: string; reviewed_at: string; notes: string }) {
    const { error } = await supabase.from("fl2_reconciliations").upsert(row, { onConflict: "user_id,business_date" });
    fail(error);
  },
  async removeExpense(id: string, userId: string) {
    const { error } = await supabase.from("fl2_expenses").delete().eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async setDayCost(userId: string, date: string, kind: DayCost, amount: number) {
    const { error } = await supabase.from("fl2_expenses").upsert(dayCostRow(userId, date, kind, amount), { onConflict: "user_id,source,source_key" });
    fail(error);
  },
  async updateDrive(id: string, userId: string, change: DriveChange) {
    const { error } = await supabase.from("fl2_segments").update(change).eq("id", id).eq("user_id", userId);
    fail(error);
  },
  /** A drive entered by hand, as the old app's "Add Aximote trip": source manual_car_trip, keyed by an id made on the phone. */
  async addDrive(userId: string, date: string, change: DriveChange): Promise<string> {
    const key = crypto.randomUUID();
    const { data, error } = await supabase.from("fl2_segments")
      .insert({ ...change, user_id: userId, business_date: date, source: "manual_car_trip", source_key: key }).select("id").single();
    fail(error);
    return data?.id ?? "";
  },
  async removeDrive(id: string, userId: string) {
    const { error } = await supabase.from("fl2_segments").delete().eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async updatePurchase(id: string, userId: string, change: { amount: number; gallons: number | null; business_date: string; purchased_at?: string | null }) {
    const { error } = await supabase.from("fl2_fuel_purchases").update(change).eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async removePurchase(id: string, userId: string) {
    const { error } = await supabase.from("fl2_fuel_purchases").delete().eq("id", id).eq("user_id", userId);
    fail(error);
  },
};

/** Runs one change, refreshes the ledger after it, whether or not it all went through, and keeps the error to show. */
export function useLedgerEdit() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (change: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      await change();
      return true;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That didn’t save. Try again.");
      return false;
    } finally {
      // Refreshed even when a later step failed: the steps before it may already be saved.
      await queryClient.invalidateQueries({ queryKey: ["ledger"] }).catch(() => undefined);
      setBusy(false);
    }
  };
  return { run, busy, problem };
}
