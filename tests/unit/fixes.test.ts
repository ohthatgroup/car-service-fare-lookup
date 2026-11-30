import { describe, expect, it } from "vitest";
import type { JobRow } from "../../src/features/ledger";
import { flagsFor, matchFix } from "../../src/features/today/fixes";
import type { DayTotals } from "../../src/features/today/totals";

const job = (id: string, fare: number | null, minutes: number | null) => ({ id, fare, working_minutes: minutes, business_date: "2026-11-25" }) as unknown as JobRow;
const day = (date: string, missing: string[], unmatched = 0, fuelCost = 12.3, drives = 1) =>
  ({ date, missing, unmatched: Array.from({ length: unmatched }, () => ({})), fuelCost, drives: Array.from({ length: drives }, () => ({})) }) as unknown as DayTotals;

describe("flagsFor", () => {
  it("opens the one job missing its fare, or the list when there are more", () => {
    const one = flagsFor({ missing: ["fares"], days: [], jobs: [job("a", null, 30), job("b", 80, 30)] });
    expect(one).toEqual([{ key: "fares", label: "Fare missing", fix: { kind: "job", id: "a" } }]);
    const two = flagsFor({ missing: ["fares"], days: [], jobs: [job("a", null, 30), job("b", null, 30)] });
    expect(two[0]?.fix).toEqual({ kind: "jobs", title: "Fare missing", ids: ["a", "b"] });
  });

  it("opens the day's gas, or the days, and a new rental period", () => {
    expect(flagsFor({ missing: ["fuel"], days: [day("2026-11-24", ["fuel"])], jobs: [] })[0])
      .toEqual({ key: "fuel", label: "Gas estimated", fix: { kind: "dayCost", cost: "fuel", date: "2026-11-24" } });
    const days = flagsFor({ missing: ["fuel"], days: [day("2026-11-24", ["fuel"]), day("2026-11-25", ["fuel"], 0, 4)], jobs: [] });
    expect(days[0]?.fix).toMatchObject({ kind: "days", open: "fuel", days: [{ date: "2026-11-25", detail: "$4" }, { date: "2026-11-24", detail: "$12.30" }] });
    expect(flagsFor({ missing: ["rental"], days: [], jobs: [] })[0]?.fix).toEqual({ kind: "rental" });
  });

  it("leaves drives to match to their own row", () => {
    expect(flagsFor({ missing: ["drives"], days: [], jobs: [] })).toEqual([]);
  });
});

describe("matchFix", () => {
  it("counts every drive to match and starts at the day, or the days newest first", () => {
    expect(matchFix([day("2026-11-24", [], 2)])).toEqual({ count: 2, fix: { kind: "drives", date: "2026-11-24" } });
    expect(matchFix([day("2026-11-24", [], 2), day("2026-11-26", [], 4), day("2026-11-25", [])])).toEqual({
      count: 6, fix: { kind: "days", title: "Match drives", open: "drives", days: [{ date: "2026-11-26", detail: "4" }, { date: "2026-11-24", detail: "2" }] },
    });
    expect(matchFix([day("2026-11-24", [])])).toEqual({ count: 0, fix: null });
  });
});
