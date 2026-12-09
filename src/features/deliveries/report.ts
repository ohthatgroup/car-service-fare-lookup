import { hoursLabel } from "../../lib/time";
import { addressOf, tally, type Mark, type Marks, type Plan } from "./plan";

export type ReportLine = { stop: number; id: number; name: string; address: string; phone?: string; mark: Mark | null };

/** Every package, in driving order, with what happened to it. */
export function reportLines(plan: Plan, marks: Marks): ReportLine[] {
  return plan.stops.flatMap(stop => stop.packages.map(item => ({ stop: stop.n, id: item.id, name: item.name, address: addressOf(stop, item), ...(item.phone ? { phone: item.phone } : {}), mark: marks.get(item.id) ?? null })));
}

const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
export const timeOf = (iso: string) => clock.format(new Date(iso));

/** "2 hr 10 min" from the first mark to the last. */
export function runTime(plan: Plan, marks: Marks): string {
  const { firstAt, lastAt } = tally(plan, marks);
  return firstAt && lastAt ? hoursLabel((Date.parse(lastAt) - Date.parse(firstAt)) / 3_600_000) : "0 min";
}

/** What a mark says in one line: "Delivered · 2:14 PM", "No answer · Left with the neighbor". */
export function markLine(mark: Mark | null): string {
  if (!mark) return "Not marked";
  if (mark.status === "delivered") return "Delivered · " + timeOf(mark.markedAt);
  return [mark.reason ?? "Not delivered", mark.note, timeOf(mark.markedAt)].filter(Boolean).join(" · ");
}

const cell = (value: string | number) => {
  let text = String(value);
  // A cell a spreadsheet would read as a formula is kept as text.
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
};

export function reportCsv(plan: Plan, marks: Marks): string {
  const rows = reportLines(plan, marks).map(line => [
    line.stop, line.name, line.address,
    line.mark ? (line.mark.status === "delivered" ? "Delivered" : "Not delivered") : "Not marked",
    line.mark?.reason ?? "", line.mark?.note ?? "", line.mark ? timeOf(line.mark.markedAt) : "",
  ]);
  return "﻿" + [["Stop", "Name", "Address", "Result", "Reason", "Note", "Time"], ...rows].map(row => row.map(cell).join(",")).join("\r\n");
}

const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
/** "Tue, Dec 8": the day a mark was made, in New York. */
export const dayOf = (iso: string) => day.format(new Date(iso));
