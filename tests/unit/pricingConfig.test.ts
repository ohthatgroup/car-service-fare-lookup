import { afterEach, describe, expect, it } from "vitest";
import { formulaOneWay, formulaPrice, formulaRoundTrip } from "../../src/features/fares/formula";
import { DEFAULT_PRICING, lateNightPercent, miniVanAddition, pricingNow, resetPricing, setPricing } from "../../src/features/pricing";

afterEach(() => { resetPricing(); });

describe("pricing from Settings > Pricing", () => {
  it("is the built-in pricing when nothing is kept, and a bad value falls back to it", () => {
    expect(setPricing({})).toEqual(DEFAULT_PRICING);
    expect(setPricing({ cityPerMile: "lots", roundTo: -5 }).cityPerMile).toBe(4.63);
    expect(setPricing(null).roundTo).toBe(5);
  });

  it("prices the formula, the round trip and its one way with the owner's rates", () => {
    // 9 mi and 50 min: 5 × 9 + 0.5 × 50 = $70, to the nearest $10.
    setPricing({ cityPerMile: 5, cityPerMinute: 0.5, roundTo: 10, roundTrip: 2 });
    expect(formulaPrice(9, 50)).toBe(70);
    expect(formulaRoundTrip(70)).toBe(140);
    expect(formulaOneWay(140)).toBe(70);
  });

  it("keeps a newer save over an older cached copy", () => {
    setPricing({ cityPerMile: 5 }, "2026-12-18T08:00:00Z");
    setPricing({ cityPerMile: 4 }, "2026-12-17T08:00:00Z");
    expect(pricingNow().cityPerMile).toBe(5);
    setPricing({ cityPerMile: 6 }, "2026-12-18T09:00:00Z");
    expect(pricingNow().cityPerMile).toBe(6);
  });

  it("adds the owner's late night percent and mini van bands", () => {
    setPricing({ lateNight: [5, 10, 15, 20, 25, 30, 35, 0], minivan: [[100, 7, 11]] });
    expect(lateNightPercent(23)).toBe(5);
    expect(lateNightPercent(6)).toBe(0);
    expect(miniVanAddition(80, undefined, "oneway")).toBe(7);
    expect(miniVanAddition(80, undefined, "round")).toBe(11);
    expect(miniVanAddition(150, undefined, "oneway")).toBeNull();
  });
});
