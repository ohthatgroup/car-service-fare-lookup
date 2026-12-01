// Google's tolls are stored out and back, so the rate counts them once, whole.
import { describe, expect, it } from "vitest";
import { mapsDraft } from "../../src/features/quote/ownRate";

// Synthetic: 92 miles, 100 minutes, $14.79 of tolls out and back.
const listed = { miles: 92, minutes: 100, tolls: 14.79 };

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
