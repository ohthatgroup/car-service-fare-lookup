import { describe, expect, it } from "vitest";
import { formulaRows } from "../../src/features/share/formulaRows";

describe("formulaRows", () => {
  const basis = { source: "formula" as const, oneWay: 185, miles: 42.5, minutes: 66, tolls: 26.17 };

  it("shows a calculated one way part by part, to the price", () => {
    expect(formulaRows({ ...basis, price: 185 }, false)).toEqual([
      { label: "Base", amount: 59.14 },
      { label: "42.5 mi × $2.35", amount: 99.88 },
      { label: "Tolls", amount: 26.17 },
      { label: "Rounding", amount: -0.19 },
      { label: "One way", amount: 185 },
    ]);
  });

  it("adds the round trip at 1.5 times the one way", () => {
    expect(formulaRows({ ...basis, price: 280 }, true)?.slice(-2)).toEqual([
      { label: "One way", amount: 185 },
      { label: "Round trip × 1.5", amount: 280 },
    ]);
  });

  it("shows nothing when the price isn't the formula's", () => {
    expect(formulaRows({ ...basis, price: 200 }, false)).toBeNull();
    expect(formulaRows({ ...basis, price: 300 }, true)).toBeNull();
    expect(formulaRows({ ...basis, oneWay: 190 }, false)).toBeNull();
    expect(formulaRows({ source: "sheet", price: 85 }, false)).toBeNull();
    expect(formulaRows(null, false)).toBeNull();
  });
});
