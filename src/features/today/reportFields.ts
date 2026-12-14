import type { ExpenseRow } from "../ledger/reportModel";

export const route = (job: { pickup: string | null; destination: string | null }) => [job.pickup, job.destination].filter(Boolean).join(" → ") || "Job";
export const expenseJobIds = (row: ExpenseRow) => [...new Set([row.job_id, ...row.job_ids].filter((id): id is string => !!id))];
