// Google's tolls are stored out and back. Split apart, each goes where it belongs; whole, the rate counts them once.
import { describe, expect, it } from "vitest";
import { mapsDraft } from "../../src/features/quote/ownRate";

// Synthetic: 92 miles, 100 minutes, $14.79 of tolls out and back.
const listed = { miles: 92, minutes: 100, tolls: 14.79 };
// Synthetic, shaped like Williamsburg to Monsey: one bridge going ($7.46), more on the way back.
const split = { miles: 44.5, minutes: 75, tolls: 30.96, tolls_out: 7.46, tolls_back: 23.5 };

describe("the rate from Google Maps", () => {
  it("one way, with the drive back empty: the road again, and the tolls only once", () => {
    expect(mapsDraft(listed, false, false)).toEqual({ miles: 92, hours: 100 / 60, tolls: 14.79, returnMiles: 92, returnHours: 100 / 60 });
  });

  it("one way, ending where the driver works: no drive back", () => {
    expect(mapsDraft(listed, false, true)).toEqual({ miles: 92, hours: 100 / 60, tolls: 14.79 });
  });

  it("a round trip doubles the miles and time, never the tolls", () => {
    expect(mapsDraft(listed, true, true)).toEqual({ miles: 184, hours: 200 / 60, tolls: 14.79 });
  });

  it("a route without Google's miles and time gives nothing", () => {
    expect(mapsDraft({ miles: null, minutes: null, tolls: null }, false, false)).toBeNull();
  });
});

describe("the rate from Google Maps with the tolls split", () => {
  it("one way ending at a base: only the trip's own tolls, the drive back's left out", () => {
    expect(mapsDraft(split, false, true)).toEqual({ miles: 44.5, hours: 75 / 60, tolls: 7.46 });
  });

  it("one way with the drive back empty: the trip's tolls with the passenger, the rest on the drive back", () => {
    expect(mapsDraft(split, false, false)).toEqual({ miles: 44.5, hours: 75 / 60, tolls: 7.46, returnMiles: 44.5, returnHours: 75 / 60, returnTolls: 23.5 });
  });

  it("a round trip: the passenger rides both ways, so both ways' tolls", () => {
    expect(mapsDraft(split, true, true)).toEqual({ miles: 89, hours: 150 / 60, tolls: 30.96 });
  });

  it("a toll-free trip out leaves the passenger's tolls at nothing", () => {
    expect(mapsDraft({ ...split, tolls_out: 0, tolls_back: 30.96 }, false, true)).toEqual({ miles: 44.5, hours: 75 / 60, tolls: 0 });
  });
});
