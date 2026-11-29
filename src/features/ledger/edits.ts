import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { rentalRecoveryRate } from "../pricing";
import { rentalOn } from "./dates";
import type { ExpenseRow, JobRow, RentalRow } from "./types";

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

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(/fetch|network/i.test(error.message) ? "No signal. Try again." : error.message);
};

export const edits = {
  async saveActuals(job: JobRow, actuals: Actuals, rentals: readonly RentalRow[], today: string) {
    const { error } = await supabase.rpc("fl2_save_actuals", actualsArgs(job, actuals, rentals, today) as never);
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
  },
  async updatePayment(id: string, userId: string, change: { amount: number; received_on: string }) {
    const { error } = await supabase.from("fl2_payments").update(change).eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async removePayment(id: string, userId: string) {
    const { error } = await supabase.from("fl2_payments").delete().eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async updateExpense(row: ExpenseRow, userId: string, change: { amount: number; jobIds?: string[] }) {
    const linked = change.jobIds ? { job_id: change.jobIds.length === 1 ? (change.jobIds[0] ?? null) : null, job_ids: change.jobIds } : {};
    const { error } = await supabase.from("fl2_expenses").update({ amount: change.amount, ...linked }).eq("id", row.id).eq("user_id", userId);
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
  async updatePurchase(id: string, userId: string, change: { amount: number; gallons: number | null; business_date: string }) {
    const { error } = await supabase.from("fl2_fuel_purchases").update(change).eq("id", id).eq("user_id", userId);
    fail(error);
  },
  async removePurchase(id: string, userId: string) {
    const { error } = await supabase.from("fl2_fuel_purchases").delete().eq("id", id).eq("user_id", userId);
    fail(error);
  },
};

/** Runs one change, refreshes the ledger after it, and keeps the error to show. */
export function useLedgerEdit() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (change: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      await change();
      await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      return true;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That didn’t save. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, problem };
}
