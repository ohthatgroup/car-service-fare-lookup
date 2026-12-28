import { describe, expect, it } from "vitest";
import { calcFare } from "../../src/features/pricing";
import { DRIVE_OUT, NO_ADJUSTMENTS, withBase } from "../../src/features/quote/adjust";
import { farEnd, outing } from "../../src/features/quote/bases";
import { withEmptyDrives, type RateDraft } from "../../src/features/quote/ownRate";

const settings = { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.6, mpg: 12.6 };
const trip: RateDraft = { miles: 39.6, hours: 50 / 60, tolls: 4.5 };
const out = { miles: 44.5, minutes: 75, tolls: 30.96, tolls_out: 7.46, tolls_back: 23.5 };
const home = { miles: 16.7, minutes: 50, tolls: 23.79, tolls_out: 23.79, tolls_back: 0 };
const takeHome = (counted: ReturnType<typeof withEmptyDrives<RateDraft>>) => calcFare({ ...counted.trip, adjustedFare: 170 }, settings, null, counted.hub);

describe("the bases' empty drives", () => {
  it("leaves the trip as it was with no base", () => {
    expect(withEmptyDrives(trip, true, { start: null, end: null })).toEqual({ trip, hub: true });
    expect(takeHome(withEmptyDrives(trip, true, { start: null, end: null })).takeHome).toBe(141.2);
  });
  it("counts both drives' gas, tolls and car time against the same price, also where the trip ends at a hub", () => {
    const both = takeHome(withEmptyDrives(trip, true, { start: out, end: home }));
    expect(both).toMatchObject({ takeHome: 59.78, recovery: 45.64, fuelCost: 28.83, suggestedFare: 145 });
    expect(both.tollsParking + both.returnTolls).toBe(35.75);
  });
  it("puts the end base's drive in place of the usual drive back, and a start base's on top of it", () => {
    const usual = { ...trip, returnMiles: 39.6, returnHours: 50 / 60, returnTolls: 4.5 };
    expect(withEmptyDrives(usual, false, { start: null, end: home }).trip).toMatchObject({ returnMiles: 16.7, returnHours: 50 / 60, returnTolls: 23.79 });
    expect(withEmptyDrives(usual, false, { start: out, end: null }).trip).toMatchObject({ returnMiles: 84.1, returnTolls: 11.96 });
  });
});

describe("the Map's figures", () => {
  const drive = { miles: 39.6, minutes: 50, tolls: 9, tolls_out: 4.5, tolls_back: 4.5 };
  it("adds the drives that are in to the trip", () => {
    expect(outing(drive, false, { start: out, end: home })).toEqual({ miles: 100.8, minutes: 175, tolls: 35.75 });
    expect(outing(drive, false, { start: out, end: null })).toEqual({ miles: 84.1, minutes: 125, tolls: 11.96 });
  });
  it("counts a round trip both ways", () => {
    expect(outing(drive, true, { start: out, end: null })).toEqual({ miles: 123.7, minutes: 175, tolls: 16.46 });
  });
  it("marks the base at the end of the road away from the stop, whichever way the road was kept", () => {
    expect(farEnd([[0, 0], [5, 5]], [5, 5])).toEqual([0, 0]);
    expect(farEnd([[5, 5], [0, 0]], [5, 5])).toEqual([0, 0]);
    expect(farEnd([], [5, 5])).toBeNull();
  });
});

it("takes a drive's charge off with the base it was for, and leaves other charges", () => {
  const adjust = { ...NO_ADJUSTMENTS, extras: { ...NO_ADJUSTMENTS.extras, addons: [{ name: DRIVE_OUT, amount: "40" }, { name: "Car seat", amount: "10" }] } };
  const next = withBase(adjust, "start", { name: "Home", address: "1 Main St" });
  expect(next.bases).toEqual({ start: { name: "Home", address: "1 Main St" } });
  expect(next.extras.addons).toEqual([{ name: "Car seat", amount: "10" }]);
  expect(withBase(next, "start", null).bases?.start).toBeUndefined();
});
