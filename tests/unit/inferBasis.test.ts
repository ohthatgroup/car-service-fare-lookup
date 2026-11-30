import { describe, expect, it } from "vitest";
import { buildCatalog } from "../../src/features/fares";
import { inferBasis } from "../../src/features/share/inferBasis";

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
