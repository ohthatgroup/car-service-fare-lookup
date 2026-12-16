import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
const { knownPrice, priceKey } = await import("./store");

const OWNER = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
const DRIVER = "0b6d1f3e-2c4a-4e8b-9f10-7a5c3d2e1b0a";
const row = (user_id: string, from_key: string, to_key: string, one_way: number | null, round_trip: number | null = null) => ({ user_id, from_key, to_key, one_way, round_trip });

describe("knownPrice", () => {
  const rows = [row(OWNER, "borough park", "jfk", 95), row(DRIVER, "borough park", "jfk", 100, 150), row(OWNER, "monsey", "williamsburg", 140)];

  it("gives a driver their own price before the public one", () => {
    expect(knownPrice(rows, DRIVER, "Borough Park", "JFK")).toEqual({ oneWay: 100, round: 150, mine: true, public: false });
  });

  it("gives everyone else the owner's public price", () => {
    expect(knownPrice(rows, null, "Borough Park", "JFK")).toEqual({ oneWay: 95, round: null, mine: false, public: true });
  });

  it("matches the route either way round, whatever the case and punctuation", () => {
    expect(knownPrice(rows, null, "Williamsburg", "monsey")?.oneWay).toBe(140);
    expect(priceKey("  1300 50th St., Brooklyn ")).toBe("1300 50th st brooklyn");
  });

  it("has nothing for a route nobody saved", () => {
    expect(knownPrice(rows, DRIVER, "Borough Park", "LGA")).toBeNull();
  });
});
