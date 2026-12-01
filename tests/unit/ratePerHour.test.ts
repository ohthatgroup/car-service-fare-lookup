import { describe, expect, test } from "vitest";
import { CALC_DEFAULTS, calcFare } from "../../src/features/pricing";

describe("price per hour, editable for one trip", () => {
  test("40 mi, 2 hr, $10 tolls is $130 at the default $55.50", () => {
    const result = calcFare({ miles: 40, hours: 2, tolls: 10 }, CALC_DEFAULTS, null, true);
    expect(result.suggestedFare).toBe(130);
  });

  test("the same trip is $140 at $60 an hour", () => {
    const result = calcFare({ miles: 40, hours: 2, tolls: 10, passengerPerHr: 60 }, CALC_DEFAULTS, null, true);
    expect(result.suggestedFare).toBe(140);
    expect(result.timeCharge).toBe(120);
  });

  test("the empty drive back stays at the car's cost when the rate changes", () => {
    const trip = { miles: 40, hours: 2, tolls: 10, returnMiles: 40, returnHours: 2, returnTolls: 10 };
    const atDefault = calcFare(trip, CALC_DEFAULTS, null, false);
    const atSixty = calcFare({ ...trip, passengerPerHr: 60 }, CALC_DEFAULTS, null, false);
    expect(atSixty.returnCharge).toBe(atDefault.returnCharge);
    expect(atDefault.timeCharge).toBe(111);
    expect(atSixty.timeCharge).toBe(120);
  });

  test("by the hour, the rate sets the hourly fee", () => {
    const cfg = { ...CALC_DEFAULTS, hourlyMiles: 20 };
    expect(calcFare({ pricing: "hourly", hours: 2 }, cfg, null, true).suggestedFare).toBe(122.12);
    expect(calcFare({ pricing: "hourly", hours: 2, passengerPerHr: 60 }, cfg, null, true).suggestedFare).toBe(131.12);
  });
});
