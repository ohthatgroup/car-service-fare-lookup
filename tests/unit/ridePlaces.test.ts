import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { homeAddress, homeName, isUnset, knownAddress, knownSpot, townOf } from "../../supabase/functions/ride-alerts/places";

const HOME = [{ id: "b", name: "Garage", address: "1 Main St, Monsey, NY" }, { id: "a", name: "Home", start: true, address: "13 Example Avenue, Brooklyn, NY" }];
const near = (spot: [number, number] | null | undefined, lon: number, lat: number) => !!spot && Math.abs(spot[0] - lon) < 0.06 && Math.abs(spot[1] - lat) < 0.06;

describe("a ride's start", () => {
  it("left out, is the driver's own base", () => {
    for (const text of ["Starting point not set", "", "  ", "Unknown", "TBD", "not provided"]) {
      expect(isUnset(text)).toBe(true);
      expect(knownAddress(text, HOME, true)).toBe("13 Example Avenue, Brooklyn, NY");
    }
    expect(homeAddress(HOME)).toBe("13 Example Avenue, Brooklyn, NY");
    expect(homeName(HOME)).toBe("Home");
  });
  it("is kept when it was given, and a stop left out is never the base", () => {
    expect(knownAddress("Bed-Stuy, Brooklyn", HOME, true)).toBe("Bed-Stuy, Brooklyn");
    expect(isUnset("Sunset Park, Brooklyn")).toBe(false);
    expect(knownAddress("Unknown", HOME, false)).toBe("Unknown");
  });
  it("named as an own place, is that place's address", () => {
    expect(knownAddress("garage", HOME, true)).toBe("1 Main St, Monsey, NY");
  });
  it("stays left out with no own place", () => {
    expect(knownAddress("Starting point not set", undefined, true)).toBe("Starting point not set");
    expect(homeAddress([])).toBeNull();
  });
});

describe("places known without a lookup", () => {
  it("are airports, to the spot", () => {
    for (const text of ["LaGuardia Airport", "LaGuardia Airport, Terminal B", "JFK Terminal 4", "John F. Kennedy International Airport", "Newark Liberty International Airport"]) {
      expect(knownSpot(text)?.about).toBe(false);
    }
    expect(near(knownSpot("LaGuardia Airport")?.at, -73.874, 40.777)).toBe(true);
  });
  it("are towns and neighborhoods, by their middle", () => {
    expect(knownSpot("Monsey, NY")).toMatchObject({ about: true });
    expect(near(knownSpot("Monsey, NY")?.at, -74.068, 41.111)).toBe(true);
    expect(near(knownSpot("Riverdale, The Bronx, NY")?.at, -73.91, 40.9)).toBe(true);
    expect(near(knownSpot("Crown Heights, Brooklyn, NY")?.at, -73.94, 40.67)).toBe(true);
    expect(near(knownSpot("Bed-Stuy, Brooklyn")?.at, -73.93, 40.69)).toBe(true);
    expect(near(knownSpot("Newark, NJ 07114")?.at, -74.18, 40.735)).toBe(true);
    expect(knownSpot("Islip, NY")?.about).toBe(true);
    expect(near(knownSpot("Lakewood NJ")?.at, -74.21, 40.09)).toBe(true);
  });
  it("leave street addresses to the lookups, but know their town", () => {
    expect(knownSpot("5 Elyise Road, Monsey, NY")).toBeNull();
    expect(near(townOf("5 Elyise Road, Monsey, NY"), -74.068, 41.111)).toBe(true);
    expect(knownSpot("13th Ave & 50th St")).toBeNull();
    // Not JFK.
    expect(knownSpot("2500 Kennedy Blvd, Jersey City, NJ")).toBeNull();
  });
  it("are never a town in another state or a whole borough", () => {
    expect(townOf("Monroe, CT")).toBeNull();
    expect(knownSpot("Brooklyn, NY")).toBeNull();
    expect(townOf("99 Nowhere St, Brooklyn, NY")).toBeNull();
  });
});

describe("the edge functions", () => {
  // The app calls them from the phone's browser, which throws an answer away unless it carries these headers.
  // Playwright adds them by itself, so only this catches a function without them.
  it.each(readdirSync("supabase/functions"))("%s answers the app's browser", name => {
    const source = readFileSync("supabase/functions/" + name + "/index.ts", "utf8");
    expect(source).toContain('"Access-Control-Allow-Origin"');
    expect(source).toMatch(/method === "OPTIONS"/);
  });
});
