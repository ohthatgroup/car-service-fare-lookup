// What one job cost and what was left of its fare: the money paid out for it, its gas, and (when counted) the
// car's time at the job's hourly car rate.
import { round2 } from "../pricing/reportModel";
import type { DriveRow, ExpenseRow, JobRow, Ledger } from "../ledger/reportModel";
import { expenseJobIds } from "./reportFields";
import { jobCarRate, jobDrives, MANUAL_FUEL, RENTAL_PAYMENT } from "./totals";

export const COST_LABEL: Record<string, string> = { toll: "Toll", parking: "Parking", charging: "Charging", other: "Other" };

export type CostLine = { expense: ExpenseRow; label: string; amount: number; jobs: number };

export type JobBreakdown = {
  fare: number;
  costs: CostLine[];
  /** Gas for the job's drives: receipts split across them, else Aximote's figure; null when no drive has one. */
  gas: number | null;
  carRate: number | null;
  carHours: number;
  carCost: number;
  keep: number;
};

/** A job's costs. A cost shared by several jobs counts its even share here. */
export function jobBreakdown(job: JobRow, ledger: Ledger, countCar: boolean): JobBreakdown {
  const costs = ledger.expenses
    .filter(row => row.source !== MANUAL_FUEL && row.source !== RENTAL_PAYMENT && expenseJobIds(row).includes(job.id))
    .map(row => {
      const jobs = expenseJobIds(row).length;
      return { expense: row, label: COST_LABEL[row.category] ?? "Other", amount: round2(row.amount / jobs), jobs };
    });
  const drives = jobDrives(job, ledger.drives);
  let gas: number | null = null;
  for (const drive of drives) {
    const cost = driveGas(drive, ledger);
    if (cost != null) gas = (gas ?? 0) + cost;
  }
  gas = gas == null ? null : round2(gas);
  const carRate = jobCarRate(job, ledger.rentals);
  const carHours = (job.working_minutes ?? 0) / 60;
  const carCost = countCar && carRate != null ? round2(carHours * carRate) : 0;
  const fare = job.fare ?? 0;
  const spent = costs.reduce((total, line) => total + line.amount, 0) + (gas ?? 0) + carCost;
  return { fare, costs, gas, carRate, carHours, carCost, keep: round2(fare - spent) };
}

/** One drive's gas: receipts split across it, else Aximote's figure; null when it has neither. */
export function driveGas(drive: DriveRow, ledger: Pick<Ledger, "allocations">): number | null {
  const split = ledger.allocations.filter(row => row.segment_id === drive.id);
  if (split.length) return round2(split.reduce((total, row) => total + row.allocated_cost, 0));
  return drive.reported_fuel_cost == null ? null : round2(drive.reported_fuel_cost);
}

const SOURCE: Record<string, string> = { manual: "Manual", whatsapp: "WhatsApp", user_reconciliation: "Reconciliation", legacy_calculator: "Old app" };

/** Where a job was logged from, in words. */
export const sourceLabel = (source: string | null | undefined) => (source ? SOURCE[source] ?? source.replace(/_/g, " ").replace(/^./, c => c.toUpperCase()) : null);
