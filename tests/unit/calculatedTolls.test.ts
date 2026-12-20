// The calculated price counts only the trip's own tolls, not the drive back's (the owner's pick, Dec 20, 2026).
import { describe, expect, it } from "vitest";
import { calculatedFare } from "../../src/features/fares/directions";
import { formulaPrice } from "../../src/features/fares/formula";

// Synthetic, shaped like Williamsburg to Monsey: one bridge going, more on the way back.
const drive = { miles: 44.5, minutes: 75, tolls: 30.96, tolls_out: 7.46, tolls_back: 23.5 };

describe("the calculated price's tolls", () => {
  it("counts the trip's own tolls, not the drive back's", () => {
    const fare = calculatedFare("Williamsburg", "Monsey", drive).fare;
    expect(fare.tolls).toBe(7.46);
    expect(fare.price).toBe("$" + formulaPrice(44.5, 75, 7.46).toFixed(2));
    expect(formulaPrice(44.5, 75, 7.46)).toBeLessThan(formulaPrice(44.5, 75, 30.96));
  });

  it("keeps the split for Your rate", () => {
    const fare = calculatedFare("Williamsburg", "Monsey", drive).fare;
    expect([fare.tolls_out, fare.tolls_back]).toEqual([7.46, 23.5]);
  });

  it("a drive kept before the split counts its tolls whole", () => {
    expect(calculatedFare("Williamsburg", "Monsey", { miles: 44.5, minutes: 75, tolls: 30.96 }).fare.tolls).toBe(30.96);
  });
});
