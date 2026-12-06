import type { Report } from "./report";

const HEADER = ["Date", "Type", "Description", "Amount", "Hours", "Paid", "Due"];

/** A cell as a spreadsheet reads it: quoted when it must be, and never read as a formula. */
function cell(value: string | number | null): string {
  if (value == null) return "";
  if (typeof value === "number") return value.toFixed(2);
  const text = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/** The report's lines, one a row, amounts signed so the Amount column adds up to take-home. */
export function reportCsv(report: Report): string {
  const rows = report.lines.map(line => [line.date, line.type, line.description, line.amount, line.hours, line.paid, line.due].map(cell).join(","));
  // The byte-order mark makes Excel read the arrows in routes as written.
  return "﻿" + [HEADER.join(","), ...rows].join("\r\n") + "\r\n";
}

/** "farelookup-2026-12-06" or "farelookup-2026-11-29-to-2026-12-04". */
export function reportName(start: string, end: string): string {
  return "farelookup-" + (start === end ? start : start + "-to-" + end);
}
