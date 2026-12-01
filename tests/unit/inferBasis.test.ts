import { describe, expect, it } from "vitest";
import { buildCatalog } from "../../src/features/fares";
import { inferAddOns, inferBasis } from "../../src/features/share/inferBasis";
import { lineLabel } from "../../src/features/share/publicFare";

// Synthetic price list: a sheet route, a formula route with its inputs, a community route and a zone grid.
const catalog = buildCatalog({
  fares: [
    { id: 1, from_place: "Monsey", category: "Airports", to_place: "JFK", price: "$225.00", round_trip: null, note: null, origin: "sheet" },
    { id: 2, from_place: "Borough Park", category: "Airports", to_place: "JFK", price: "$110.00", round_trip: "$165.00", note: null, origin: "formula", miles: 20.6, minutes: 48, tolls: 0 },
    { id: 3, from_place: "Borough Park", category: "Other", to_place: "Queens Yeshiva", price: "$90", round_trip: null, note: null, origin: "community" },
  ],
  grid: [{ base: "Borough Park", row_index: 0, row_label: "X", col_index: 0, col_label: "Y", price: "$36" }],
  rules: [{ base: "Borough Park", airport_pickup_fee: null, minivan_brackets: null, grid_label: "Flatbush zone fare" }],
});

describe("inferBasis", () => {
  it("keeps a source the fare already carries", () => {
    expect(inferBasis({ amount: "$50", basis: { source: "rate" } }, catalog)).toEqual({ source: "rate" });
  });

  it("finds a sheet price the other way round, as the quote did", () => {
    expect(inferBasis({ from: "JFK", to: "Monsey", round: false, amount: "$225", lines: [] }, catalog))
      .toEqual({ source: "sheet", price: 225 });
  });

  it("finds a formula price with its miles, minutes and tolls, one way or round trip", () => {
    expect(inferBasis({ from: "Borough Park", to: "JFK", round: true, amount: "$165" }, catalog))
      .toEqual({ source: "formula", price: 165, oneWay: 110, miles: 20.6, minutes: 48, tolls: 0 });
  });

  it("counts the add-ons the driver shared", () => {
    const fare = { from: "Borough Park", to: "JFK", amount: "$125", lines: [{ label: "Base fare", amount: 110 }, { label: "Mini van", amount: 15 }] };
    expect(inferBasis(fare, catalog)).toMatchObject({ source: "formula", price: 110 });
  });

  it("finds a community price and a zone fare", () => {
    expect(inferBasis({ from: "Borough Park", to: "Queens Yeshiva", amount: "$90" }, catalog)).toEqual({ source: "community", price: 90 });
    expect(inferBasis({ from: "Borough Park", to: "Flatbush zone fare · X × Y", amount: "$36" }, catalog)).toEqual({ source: "zone", price: 36 });
  });

  it("calls the price the driver's own when it no longer adds up, or the route isn't on the list", () => {
    // An old link from before the price changed, or with add-ons it doesn't list, can't say which it was.
    expect(inferBasis({ from: "Borough Park", to: "JFK", amount: "$85" }, catalog)).toEqual({ source: "custom" });
    expect(inferBasis({ from: "Lakewood", to: "Monsey", amount: "$200" }, catalog)).toEqual({ source: "custom" });
  });

  it("waits for the price list", () => {
    expect(inferBasis({ from: "JFK", to: "Monsey", amount: "$225" }, undefined)).toBeNull();
  });
});

// The same kind of list with the larger-vehicle and airport pickup charges set for its base.
const charged = buildCatalog({
  fares: [
    { id: 1, from_place: "Midwood", category: "Airports", to_place: "JFK", price: "$85.00", round_trip: "$130.00", note: null, origin: "sheet" },
    { id: 2, from_place: "Midwood", category: "Brooklyn", to_place: "Kensington", price: "$55", round_trip: null, note: null, origin: "formula", miles: 8, minutes: 40, tolls: 0 },
  ],
  grid: [],
  rules: [{ base: "Midwood", airport_pickup_fee: 5, minivan_brackets: [[50, 5, 8], [100, 10, 15]], grid_label: null }],
});

describe("inferAddOns", () => {
  const sheet = { source: "sheet" as const, price: 85 };

  it("names the larger vehicle when that is what was added", () => {
    expect(inferAddOns({ from: "Midwood", to: "Kensington", amount: "$65", lines: [] }, { source: "formula", price: 55 }, charged))
      .toEqual([{ label: "Minivan / SUV (8 passenger)", amount: 10 }]);
    expect(inferAddOns({ from: "Midwood", to: "JFK", round: true, amount: "$145", lines: [] }, { source: "sheet", price: 130 }, charged))
      .toEqual([{ label: "Minivan / SUV (8 passenger)", amount: 15 }]);
  });

  it("names the airport pickup, alone or with the larger vehicle, only when picked up at the airport", () => {
    expect(inferAddOns({ from: "JFK", to: "Midwood", amount: "$90", lines: [] }, sheet, charged)).toEqual([{ label: "Airport pickup", amount: 5 }]);
    expect(inferAddOns({ from: "JFK", to: "Midwood", amount: "$100", lines: [] }, sheet, charged))
      .toEqual([{ label: "Airport pickup", amount: 5 }, { label: "Minivan / SUV (8 passenger)", amount: 10 }]);
    expect(inferAddOns({ from: "Midwood", to: "JFK", amount: "$90", lines: [] }, sheet, charged)).toEqual([{ label: "Driver's add-ons", amount: 5 }]);
  });

  it("calls anything else the driver's add-ons", () => {
    expect(inferAddOns({ from: "Midwood", to: "JFK", amount: "$112.50", lines: [] }, sheet, charged)).toEqual([{ label: "Driver's add-ons", amount: 27.5 }]);
  });

  it("leaves a fare alone that carries its lines, adds nothing, or has no list price", () => {
    expect(inferAddOns({ from: "Midwood", to: "JFK", amount: "$95", lines: [{ label: "Base fare", amount: 85 }, { label: "Wait", amount: 10 }] }, sheet, charged)).toBeNull();
    expect(inferAddOns({ from: "Midwood", to: "JFK", amount: "$85", lines: [] }, sheet, charged)).toBeNull();
    expect(inferAddOns({ from: "Midwood", to: "JFK", amount: "$95", lines: [] }, { source: "custom" }, charged)).toBeNull();
    expect(inferAddOns({ from: "Midwood", to: "JFK", amount: "$95", lines: [] }, sheet, undefined)).toBeNull();
  });

  it("shows an older link's mini van under today's name", () => {
    expect(lineLabel("Mini van")).toBe("Minivan / SUV (8 passenger)");
    expect(lineLabel("Wait")).toBe("Wait");
  });
});
