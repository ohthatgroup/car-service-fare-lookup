import type { Missing } from "./totals";

export const REPORT_FLAG_LABELS = {
  fares: "Fare missing",
  hours: "Working time missing",
  times: "Start time missing",
  rental: "No rental period",
  fuel: "No gas",
} as const;

export function reportFlagLabels(missing: readonly Missing[]): string[] {
  return missing.flatMap(key => key === "drives" ? [] : [REPORT_FLAG_LABELS[key]]);
}
