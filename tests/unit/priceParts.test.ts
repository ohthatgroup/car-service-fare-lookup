// A calculated price in its parts: they add up to it, and what's typed over them re-prices it for that quote.
import { describe, expect, it } from "vitest";
import { calculatedFare } from "../../src/features/fares/directions";
import { formulaPrice, formulaRoundTrip } from "../../src/features/fares/formula";
import { priceParts, withParts, type PriceParts } from "../../src/features/fares/parts";
import { DEFAULT_PRICING } from "../../src/features/pricing";

// Synthetic: a longer trip, and a city one.
const long = calculatedFare("A", "B", { miles: 39.6, minutes: 50, tolls: 9, tolls_out: 4.5, tolls_back: 4.5 });
const city = calculatedFare("A", "C", { miles: 8, minutes: 30, tolls: 0 });
const cents = (value: number) => Math.round(value * 100) / 100;
const sum = (p: PriceParts) => cents(p.base + p.milesAmount + p.minutesAmount + p.tolls + p.back + p.rounding);

describe("a calculated price's parts", () => {
  it("add up to the price the formula gives, one way and return", () => {
    for (const match of [long, city]) {
      const { miles, minutes, tolls } = match.fare;
      const oneWay = formulaPrice(miles ?? 0, minutes ?? 0, tolls ?? 0);
      const there = priceParts(match.fare, {}, false, DEFAULT_PRICING);
      expect([there.trip, sum(there)]).toEqual([oneWay, oneWay]);
      const both = priceParts(match.fare, {}, true, DEFAULT_PRICING);
      expect([both.trip, sum(both)]).toEqual([formulaRoundTrip(oneWay), formulaRoundTrip(oneWay)]);
    }
  });

  it("follow a rate typed over Pricing's", () => {
    const parts = priceParts(long.fare, { perMile: 1.6 }, false, DEFAULT_PRICING);
    expect(parts).toMatchObject({ base: 59.14, milesAmount: 63.36, tolls: 4.5, oneWay: 125, rounding: -2 });
    expect(withParts(long, parts, false, DEFAULT_PRICING).fare).toMatchObject({ price: "$125.00", round_trip: "$190.00", miles: 39.6 });
  });

  it("keep the drive's own formula while its miles are typed", () => {
    expect(priceParts(long.fare, { miles: 3 }, false, DEFAULT_PRICING).city).toBe(false);
    expect(priceParts(city.fare, { miles: 80 }, false, DEFAULT_PRICING).city).toBe(true);
  });

  it("a typed zero counts as zero", () => {
    expect(priceParts(long.fare, { base: 0, tolls: 0 }, false, DEFAULT_PRICING)).toMatchObject({ base: 0, tolls: 0, oneWay: 95 });
  });

  it("both ways' tolls cost the trip once, with none left for the drive back", () => {
    const parts = priceParts({ ...long.fare, tolls: 9 }, {}, false, DEFAULT_PRICING);
    expect(withParts(long, parts, true, DEFAULT_PRICING).fare).toMatchObject({ price: "$160.00", tolls: 9, tolls_out: 9, tolls_back: 0 });
    expect(withParts(long, priceParts(long.fare, {}, false, DEFAULT_PRICING), false, DEFAULT_PRICING).fare).toMatchObject({ tolls_out: 4.5, tolls_back: 4.5 });
  });
});
