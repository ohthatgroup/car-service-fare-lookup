import { describe, expect, it } from "vitest";
import { MINIVAN, NO_EXTRAS, sheetQuote } from "../../src/features/pricing";
import { shareTextFor } from "../../src/features/share/publicFare";
import type { FareMatch } from "../../src/features/fares";

const rule = { base: "Borough Park", airport_pickup_fee: null, minivan_brackets: [[100, 10, 15] as [number, number, number]], grid_label: null };
const match = { reversed: false, fare: { id: 1, from_place: "Borough Park", to_place: "JFK", category: "Airports", note: null, origin: "sheet", price: "$85", round_trip: "$130", miles: null, minutes: null, tolls: null } } as unknown as FareMatch;
const quote = (minivanLabel?: string) => sheetQuote({ match, trip: "oneway", minivan: true, minivanLabel, airport: false, customPrice: null, extras: NO_EXTRAS }, rule);

describe("the mini van line's name", () => {
  it("is the driver's own when set, else the built-in one", () => {
    expect(quote("Suburban (7 passenger)").lines).toContainEqual({ label: "Suburban (7 passenger)", amount: 10 });
    expect(quote("  ").lines).toContainEqual({ label: MINIVAN, amount: 10 });
    expect(quote().lines).toContainEqual({ label: MINIVAN, amount: 10 });
  });

  it("names the car in the share text", () => {
    const lines = [{ label: "Base fare", amount: 85 }, { label: "Suburban (7 passenger)", amount: 10 }];
    expect(shareTextFor({ amount: "$95", lines }, "Suburban (7 passenger)")).toBe("$95\nSuburban (7 passenger)");
    expect(shareTextFor({ amount: "$95", lines: [{ label: "Base fare", amount: 85 }, { label: "Mini van", amount: 10 }] })).toBe("$95\n" + MINIVAN);
  });
});
