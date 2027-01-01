// A Borough Park trip is priced by the area its other end is in, found from the kept drive's road.
import { afterEach, describe, expect, it } from "vitest";
import { areaOf, isLocal, tripArea } from "../../src/features/fares/areas";
import { calculatedFare } from "../../src/features/fares/directions";
import { priceParts, withParts, type PriceParts } from "../../src/features/fares/parts";
import { DEFAULT_PRICING, resetPricing, setPricing } from "../../src/features/pricing";
import { formulaRows } from "../../src/features/share/formulaRows";
import { polylineOf } from "./polylineOf";

afterEach(() => { resetPricing(); });

type At = readonly [number, number];
const BOROUGH_PARK: At = [40.63503, -73.99212];
const AIRPORT: At = [40.6552, -73.80749];
const MONSEY: At = [41.11121, -74.06841];
const PLACES: Record<string, Record<string, At>> = {
  brooklyn: {
    Williamsburg: [40.70813, -73.95706], "Crown Heights": [40.66945, -73.94223], Canarsie: [40.64024, -73.90606], Greenpoint: [40.73, -73.951],
    "Red Hook": [40.672, -74.011], "Sea Gate": [40.576, -74.007], "Cypress Hills": [40.689, -73.875], Bushwick: [40.6995, -73.9125], "Bay Ridge": [40.637, -74.036],
  },
  queens: {
    JFK: AIRPORT, LaGuardia: [40.76615, -73.86299], "Long Island City": [40.75231, -73.92771], Maspeth: [40.723, -73.908], Ridgewood: [40.7, -73.906],
    "Far Rockaway": [40.59988, -73.74497], "Five Towns": [40.62293, -73.72413], "Great Neck": [40.788, -73.728], Islip: [40.789, -73.098],
  },
  manhattan: {
    "Wall Street": [40.706, -74.009], "Roosevelt Island": [40.762, -73.95], "Washington Heights": [40.85, -73.94], Bronx: [40.84475, -73.86496], Riverdale: [40.89961, -73.90883],
    Yonkers: [40.931, -73.899], "White Plains": [41.034, -73.763], Peekskill: [41.29, -73.92], Stamford: [41.04344, -73.55025],
  },
  newJersey: {
    "Staten Island": [40.61318, -74.12141], "St. George": [40.643, -74.074], Newark: [40.68881, -74.19111], "Jersey City": [40.725, -74.03586], "Union City": [40.769, -74.02], Lakewood: [40.08641, -74.21528],
    Monsey: MONSEY, Nyack: [41.09, -73.918], Monroe: [41.33074, -74.18682], Monticello: [41.655, -74.689], "Philadelphia airport": [39.87696, -75.24659],
  },
};

describe("areaOf", () => {
  for (const [area, places] of Object.entries(PLACES)) {
    it("places " + Object.keys(places).join(", ") + " in " + area, () => {
      expect(Object.entries(places).filter(([, [lat, lng]]) => areaOf([lng, lat]) !== area).map(([name]) => name)).toEqual([]);
    });
  }
  it("is none for New Haven, Boston and Baltimore", () => {
    expect([[41.3083, -72.9279], [42.3601, -71.0589], [39.2905, -76.6104]].map(([lat = 0, lng = 0]) => areaOf([lng, lat]))).toEqual([null, null, null]);
  });
});

describe("tripArea", () => {
  it("is the other end's, whichever way the trip goes", () => {
    expect(tripArea(polylineOf([BOROUGH_PARK, [40.7, -74], MONSEY]))).toBe("newJersey");
    expect(tripArea(polylineOf([MONSEY, [40.7, -74], BOROUGH_PARK]))).toBe("newJersey");
  });
  it("is null outside every area", () => {
    expect(tripArea(polylineOf([BOROUGH_PARK, [39.2905, -76.6104]]))).toBeNull();
  });
  it("leaves out trips with no end in Borough Park, a local ride inside it, and a drive with no road kept", () => {
    expect(tripArea(polylineOf([[40.70813, -73.95706], MONSEY]))).toBeUndefined();
    expect(tripArea(polylineOf([BOROUGH_PARK, [40.6397, -73.9986]]))).toBeUndefined();
    expect(tripArea(null)).toBeUndefined();
    expect(tripArea("")).toBeUndefined();
  });
});

describe("isLocal", () => {
  const INSIDE: Record<string, At> = { "1300 50th St": [40.634, -73.9915], "Maimonides": [40.6397, -73.9986], "39th St and 13th Ave": [40.6405, -73.9865], "18th Ave and 60th St": [40.621, -73.987], "47th St by McDonald Ave": [40.63, -73.9785] };
  const OUTSIDE: Record<string, At> = { Kensington: [40.6445, -73.974], "Sunset Park, 5th Ave": [40.6455, -74.0085], "Dyker Heights, 75th St": [40.6195, -74.0105], Bensonhurst: [40.611, -73.997], Midwood: [40.622, -73.965], Flatbush: [40.64147, -73.95939] };
  it("is a ride with both ends in Borough Park, and not one with an end a few blocks past its edge", () => {
    for (const [name, at] of Object.entries(INSIDE)) expect([name, isLocal(polylineOf([BOROUGH_PARK, at])), isLocal(polylineOf([at, BOROUGH_PARK]))]).toEqual([name, true, true]);
    for (const [name, at] of Object.entries(OUTSIDE)) {
      const line = polylineOf([BOROUGH_PARK, at]);
      expect([name, isLocal(line), tripArea(line)]).toEqual([name, false, "brooklyn"]);
    }
    expect(isLocal(polylineOf([[40.70813, -73.95706], MONSEY]))).toBe(false);
    expect(isLocal(null)).toBe(false);
  });
});

const sum = (p: PriceParts) => Math.round((p.base + p.milesAmount + p.minutesAmount + p.tolls + p.back + p.rounding) * 100) / 100;
const monsey = (ends: At[] = [BOROUGH_PARK, MONSEY]) => calculatedFare("A", "B", { miles: 48.5, minutes: 86, tolls: 29.71, tolls_out: 7.46, tolls_back: 22.25, polyline: polylineOf(ends) });

describe("a Borough Park trip's calculated price", () => {
  it("is the area's base and miles with the tolls in them, and a return less the area's", () => {
    // $85 + 48.5 mi × $2.25 = $194.13; the return is 1.5 times $195, less $20 = $272.50.
    for (const ends of [[BOROUGH_PARK, MONSEY], [MONSEY, BOROUGH_PARK]]) expect(monsey(ends).fare).toMatchObject({ area: "newJersey", price: "$195.00", round_trip: "$275.00", tolls: 7.46, tolls_back: 22.25 });
    for (const [round, trip] of [[false, 195], [true, 275]] as const) {
      const parts = priceParts(monsey().fare, {}, round, DEFAULT_PRICING);
      expect(parts).toMatchObject({ city: false, tollsIncluded: true, tolls: 0, base: 85, perMile: 2.25, trip });
      expect(sum(parts)).toBe(trip);
    }
  });

  it("still costs the driver the drive's own tolls", () => {
    const match = monsey();
    expect(withParts(match, priceParts(match.fare, {}, false, DEFAULT_PRICING), false, DEFAULT_PRICING).fare).toMatchObject({ price: "$195.00", round_trip: "$275.00", tolls: 7.46, tolls_out: 7.46, tolls_back: 22.25 });
  });

  it("takes every other town's rates, tolls on top, outside every area or when those are picked", () => {
    // $59.14 + 48.5 mi × $2.35 + $7.46.
    expect(priceParts({ ...monsey().fare, area: null }, {}, false, DEFAULT_PRICING)).toMatchObject({ base: 59.14, tolls: 7.46, tollsIncluded: false, trip: 180 });
  });

  it("follows the owner's rates, and a bad one falls back to the built-in one", () => {
    setPricing({ areas: { newJersey: { base: 100, perMile: 2, returnLess: 0 }, brooklyn: { base: "lots" } } });
    expect(monsey().fare).toMatchObject({ price: "$195.00", round_trip: "$295.00" });
    expect(setPricing({ areas: "none" }).areas).toEqual(DEFAULT_PRICING.areas);
  });

  it("leaves every other town's price as it was", () => {
    const fare = monsey([[40.70813, -73.95706], MONSEY]).fare;
    expect(fare).toMatchObject({ price: "$180.00", round_trip: "$270.00" });
    expect("area" in fare).toBe(false);
  });

  it("adds up on a shared link", () => {
    const basis = { source: "formula" as const, oneWay: 195, miles: 48.5, minutes: 86, tolls: 7.46, area: "newJersey" as const };
    expect(formulaRows({ ...basis, price: 275 }, true)).toEqual([
      { label: "Base, tolls included", amount: 85 }, { label: "48.5 mi × $2.25", amount: 109.13 }, { label: "Rounding", amount: 0.87 },
      { label: "One way", amount: 195 }, { label: "Round trip × 1.5, less $20", amount: 275 },
    ]);
  });
});
