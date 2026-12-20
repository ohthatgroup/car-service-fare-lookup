// The Tolls menu's Trip and return: the calculated price again with both ways' tolls, rounded like any other.
import { describe, expect, it } from "vitest";
import { calculatedFare, withTolls } from "../../src/features/fares/directions";
import { formulaPrice, formulaRoundTrip } from "../../src/features/fares/formula";

// Synthetic, shaped like Williamsburg to Monsey.
const trip = calculatedFare("Williamsburg", "Monsey", { miles: 44.5, minutes: 75, tolls: 30.96, tolls_out: 7.46, tolls_back: 23.5 });

describe("Trip and return tolls", () => {
  it("prices both ways' tolls through the formula, so the price stays rounded", () => {
    const both = withTolls(trip, 30.96).fare;
    const price = formulaPrice(44.5, 75, 30.96);
    expect(both.price).toBe("$" + price.toFixed(2));
    expect(both.round_trip).toBe("$" + formulaRoundTrip(price).toFixed(2));
    expect(both.tolls).toBe(30.96);
    expect(price % 5).toBe(0);
  });

  it("keeps the split for Your rate", () => {
    expect([withTolls(trip, 30.96).fare.tolls_out, withTolls(trip, 30.96).fare.tolls_back]).toEqual([7.46, 23.5]);
  });
});
