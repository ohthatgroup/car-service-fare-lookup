import { workDay } from "./dates";
import { withRentalHours } from "./rentalHours";
import type { Ledger } from "./types";

/**
 * The ledger with anything timed before 4 AM on the night before: a drive, a ride with a start time, a gas receipt
 * with its time. The database keeps each on its calendar date; Today, closing a day and reports go by the work day.
 * Each rental also carries the hours worked in it, which its car rate follows once they pass the plan.
 */
export function onWorkDays(ledger: Ledger): Ledger {
  const shift = <T extends { business_date: string }>(row: T, at: string | null | undefined): T => {
    if (!at || !row.business_date) return row;
    const day = workDay(new Date(at));
    return day === row.business_date ? row : { ...row, business_date: day };
  };
  return withRentalHours({
    ...ledger,
    drives: ledger.drives.map(row => shift(row, row.started_at)),
    jobs: ledger.jobs.map(row => shift(row, row.started_at)),
    purchases: ledger.purchases.map(row => shift(row, row.purchased_at)),
  });
}
