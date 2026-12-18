import { describe, expect, it } from "vitest";
import { Ledger, ownPlaceAt, startPlace, streetKey, type DriveRow, type JobRow } from "../../src/features/ledger";
import { toMatch } from "../../src/features/today/sync";

const home = { id: "h", name: "Home", address: "1300 50th Street, Brooklyn, NY 11219" };
const base = { id: "b", name: "Base", address: "27 Main St, Monsey, NY 10952", start: true };

describe("own places", () => {
  it("knows an address by its street line, whatever way the street is written", () => {
    expect(streetKey("1300 50th Street, Brooklyn, NY 11219")).toBe("1300 50th st");
    expect(ownPlaceAt([home], "1300 50th St, Brooklyn, NY")?.id).toBe("h");
    expect(ownPlaceAt([home], "1302 50th St, Brooklyn, NY")).toBeNull();
    // A bare town has no house number and could be any stop.
    expect(ownPlaceAt([{ ...home, address: "Monsey, NY" }], "Monsey, NY")).toBeNull();
  });

  it("starts rides and runs at the marked place, else the first", () => {
    expect(startPlace([home, base])?.id).toBe("b");
    expect(startPlace([home])?.id).toBe("h");
    expect(startPlace(undefined)).toBeNull();
  });
});

const drive = (id: string, over: Partial<DriveRow>): DriveRow => ({
  id, job_id: null, business_date: "2026-11-30", started_at: null, ended_at: null, category: "unclassified", source: "aximote", source_key: null,
  origin: null, destination: null, distance_mi: 5, duration_minutes: 20, reported_fuel_cost: null, fuel_gallons: null, ...over,
});
const job = (id: string, created_at: string): JobRow => ({
  id, business_date: "2026-11-30", pickup: "Borough Park", destination: "JFK", customer: null, status: "completed", review_state: "unverified",
  fare: 85, working_minutes: null, waiting_minutes: null, driving_minutes: null, rental_id: null, rental_hourly_snapshot: null,
  started_at: null, created_at, drive_ids: null,
});

describe("drives at the driver's own places", () => {
  it("never takes one for the ride: from home is the drive to the pickup, home to home is personal", () => {
    const drives = [
      // From home to the pickup: longer than the ride itself.
      drive("out", { started_at: "2026-11-30T13:00:00Z", ended_at: "2026-11-30T13:40:00Z", distance_mi: 30, origin: home.address, destination: "Borough Park, Brooklyn" }),
      drive("ride", { started_at: "2026-11-30T13:45:00Z", ended_at: "2026-11-30T14:20:00Z", distance_mi: 18, origin: "Borough Park, Brooklyn", destination: "JFK Airport" }),
      drive("errand", { started_at: "2026-11-30T20:00:00Z", ended_at: "2026-11-30T20:20:00Z", origin: home.address, destination: "1300 50th St, Brooklyn, NY" }),
    ];
    const ledger = Ledger.parse({ settings: { ownPlaces: [home] }, rentals: [], jobs: [job("j1", "2026-11-30T14:21:00Z")], drives });
    const kinds = Object.fromEntries(toMatch("2026-11-30", ledger).map(({ drive, suggested }) => [drive.id, suggested]));
    expect(kinds.out).toEqual({ jobId: "j1", kind: "pickup" });
    expect(kinds.ride).toEqual({ jobId: "j1", kind: "passenger" });
    expect(kinds.errand).toEqual({ jobId: null, kind: "personal" });
  });

  it("takes a drive that ends at home for the drive back from the last ride", () => {
    const drives = [
      drive("ride", { started_at: "2026-11-30T13:45:00Z", ended_at: "2026-11-30T14:20:00Z", category: "passenger", job_id: "j1", origin: "Borough Park", destination: "JFK Airport" }),
      drive("home", { started_at: "2026-11-30T14:30:00Z", ended_at: "2026-11-30T15:10:00Z", origin: "JFK Airport", destination: "1300 50th St, Brooklyn" }),
    ];
    const ledger = Ledger.parse({ settings: { ownPlaces: [home] }, rentals: [], jobs: [job("j1", "2026-11-30T14:21:00Z")], drives });
    expect(toMatch("2026-11-30", ledger).find(row => row.drive.id === "home")?.suggested).toEqual({ jobId: "j1", kind: "empty_return" });
  });
});
