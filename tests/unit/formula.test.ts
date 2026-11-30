import { describe, expect, it } from "vitest";
import { formulaParts, formulaPrice, formulaRoundTrip } from "../../src/features/fares/formula";

describe("formulaPrice", () => {
  it("prices a city trip by the mile and the minute, and a longer one by a base and the mile, tolls on top, to $5", () => {
    // 20.6 mi is over 15: $59.14 + 2.35 × 20.6 = $107.55, so $110.
    expect(formulaPrice(20.6, 48)).toBe(110);
    // 9 mi and 50 min: 4.63 × 9 + 0.42 × 50 = $62.67, so $65.
    expect(formulaPrice(9, 50)).toBe(65);
    // 7.9 mi, 31 min and the Verrazzano: $36.58 + $13.02 + $7.46 = $57.06, so $55.
    expect(formulaPrice(7.9, 31, 7.46)).toBe(55);
  });
});

describe("formulaParts", () => {
  it("shows a city trip as its miles and minutes, then tolls", () => {
    expect(formulaParts(4.8, 42, 9, 50)).toEqual({
      price: 50,
      parts: [
        { label: "4.8 mi × $4.63", amount: 22.22 },
        { label: "42 min × $0.42", amount: 17.64 },
        { label: "Tolls", amount: 9 },
        { label: "Rounding", amount: 1.14 },
      ],
    });
  });

  it("shows a longer trip as the base and its miles, and leaves out tolls of nothing", () => {
    expect(formulaParts(51, 80, 0, 180)).toEqual({
      price: 180,
      parts: [
        { label: "Base", amount: 59.14 },
        { label: "51 mi × $2.35", amount: 119.85 },
        { label: "Rounding", amount: 1.01 },
      ],
    });
  });

  it("rounds down as a negative part, so the parts add up to the price", () => {
    // $59.14 + 2.35 × 92 + $14.79 = $290.13, so $290.
    const formula = formulaParts(92, 100, 14.79, 290);
    expect(formula?.parts.at(-1)).toEqual({ label: "Rounding", amount: -0.13 });
    expect(formula?.parts.reduce((sum, part) => sum + part.amount, 0)).toBeCloseTo(290, 2);
  });

  it("shows nothing when the parts don't reach the price the sheet holds", () => {
    expect(formulaParts(51, 80, 0, 200)).toBeNull();
  });
});

describe("formulaRoundTrip", () => {
  it("is one and a half one ways, to the nearest $5, halves up", () => {
    expect(formulaRoundTrip(55)).toBe(85);
    expect(formulaRoundTrip(135)).toBe(205);
    expect(formulaRoundTrip(120)).toBe(180);
  });
});
