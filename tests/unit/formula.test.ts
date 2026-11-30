import { describe, expect, it } from "vitest";
import { formulaPrice } from "../../src/features/fares/formula";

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
