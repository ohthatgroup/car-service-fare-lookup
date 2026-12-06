import type { Report } from "./report";

const HEADER = ["Date", "Ride", "Customer", "Income", "Gas", "Tolls", "Parking", "Other", "Car", "Expenses", "Net", "Balance"];

/** A cell as a spreadsheet reads it: quoted when it must be, and never read as a formula. */
function cell(value: string | number | null): string {
  if (value == null) return "";
  if (typeof value === "number") return value.toFixed(2);
  const text = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/** A ride or a day's costs a row, each cost in its own column, and the balance running down to take-home. */
export function reportCsv(report: Report): string {
  // A cost a ride didn't have is left blank, so the ones it did stand out.
  const cost = (value: number) => (value ? value : null);
  const rows = report.rows.map(row => [
    row.date, row.ride, row.customer, row.income, cost(row.gas), cost(row.tolls), cost(row.parking), cost(row.other), cost(row.car), row.expenses, row.net, row.balance,
  ].map(cell).join(","));
  // The byte-order mark makes Excel read the arrows in routes as written.
  return "﻿" + [HEADER.join(","), ...rows].join("\r\n") + "\r\n";
}

/** "farelookup-2026-12-06" or "farelookup-2026-11-29-to-2026-12-04". */
export function reportName(start: string, end: string): string {
  return "farelookup-" + (start === end ? start : start + "-to-" + end);
}
