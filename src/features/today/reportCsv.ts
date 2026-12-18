import { clockLabel } from "./format";
import type { Report, ReportJob, ReportRow } from "./report";
import type { Show } from "./reportShows";

type Column = { name: string; show: Show | null; value: (row: ReportRow, job: ReportJob | undefined) => string | number | null };
// A cost a ride didn't have is left blank, so the ones it did stand out.
const cost = (value: number) => (value ? value : null);
const COLUMNS: Column[] = [
  { name: "Date", show: null, value: row => row.date },
  { name: "Ride", show: null, value: row => row.ride },
  { name: "Customer", show: null, value: row => row.customer },
  { name: "Start", show: "times", value: (_, job) => (job?.start ? clockLabel(job.start) : null) },
  { name: "End", show: "times", value: (_, job) => (job?.end ? clockLabel(job.end) : null) },
  { name: "Working minutes", show: "times", value: (_, job) => job?.minutes ?? null },
  { name: "Waiting minutes", show: "times", value: (_, job) => job?.waiting || null },
  { name: "Payment method", show: "method", value: (_, job) => job?.methods.join(", ") || null },
  { name: "Notes", show: "notes", value: (_, job) => job?.notes ?? null },
  { name: "Income", show: "fares", value: row => row.income },
  { name: "Paid", show: "paid", value: (_, job) => (job && job.fare != null ? job.paid : null) },
  { name: "Due", show: "paid", value: (_, job) => cost(job?.due ?? 0) },
  { name: "Gas", show: "costs", value: row => cost(row.gas) },
  { name: "Tolls", show: "costs", value: row => cost(row.tolls) },
  { name: "Parking", show: "costs", value: row => cost(row.parking) },
  { name: "Other", show: "costs", value: row => cost(row.other) },
  { name: "Car", show: "costs", value: row => cost(row.car) },
  { name: "Expenses", show: "costs", value: row => row.expenses },
  { name: "Net", show: "costs", value: row => row.net },
  { name: "Balance", show: "costs", value: row => row.balance },
];

/** A cell as a spreadsheet reads it: quoted when it must be, and never read as a formula. */
function cell(value: string | number | null): string {
  if (value == null) return "";
  if (typeof value === "number") return value.toFixed(2);
  const text = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/**
 * A ride or a day's costs a row, each cost in its own column, and the balance running down to take-home. Only the
 * columns the report shows are there.
 */
export function reportCsv(report: Report): string {
  const columns = COLUMNS.filter(column => !column.show || report.shows[column.show]);
  const jobs = new Map(report.jobs.map(job => [job.id, job]));
  const rows = report.rows.map(row => {
    const job = row.jobId ? jobs.get(row.jobId) : undefined;
    return columns.map(column => cell(column.value(row, job))).join(",");
  });
  // The byte-order mark makes Excel read the arrows in routes as written.
  return "\uFEFF" + [columns.map(column => column.name).join(","), ...rows].join("\r\n") + "\r\n";
}

/** "farelookup-2026-12-06" or "farelookup-2026-11-29-to-2026-12-04". */
export function reportName(start: string, end: string): string {
  return "farelookup-" + (start === end ? start : start + "-to-" + end);
}
