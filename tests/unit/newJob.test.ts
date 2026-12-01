import { describe, expect, it } from "vitest";
import { buildCatalog, CatalogData } from "../../src/features/fares";
import { jobEntry, withPending, type Ledger } from "../../src/features/ledger";
import { listedFare, stopFor } from "../../src/features/today/newJob";
import catalogJson from "../fixtures/catalog.json";

const catalog = buildCatalog(CatalogData.parse(catalogJson));

describe("a new job made while matching a drive", () => {
  it("takes a stop Aximote named only when the price list has it", () => {
    expect(stopFor(catalog, "Borough Park")).toBe("Borough Park");
    expect(stopFor(catalog, " monsey ")).toBe("Monsey");
    expect(stopFor(catalog, "New York")).toBe("");
    expect(stopFor(catalog, null)).toBe("");
  });

  it("takes the listed one-way fare, either way round, and none for a range or an unlisted route", () => {
    expect(listedFare(catalog, "Borough Park", "JFK")).toBe(85);
    expect(listedFare(catalog, "JFK", "Borough Park")).toBe(85);
    expect(listedFare(catalog, "Borough Park", "Bensonhurst")).toBeNull();
    expect(listedFare(catalog, "Williamsburg", "Borough Park")).toBeNull();
    expect(listedFare(catalog, "Borough Park", "")).toBeNull();
  });

  it("is in the day's jobs, with its fare and payment, before the drive is matched to it", () => {
    const ledger = { jobs: [], payments: [], expenses: [], purchases: [], drives: [], rentals: [] } as unknown as Ledger;
    const entry = jobEntry({ userId: "u1", pickup: "Monsey", destination: "JFK", fare: 165, date: "2026-11-30", paid: true, workingMinutes: 106.45 }, [], "job-1");
    const day = withPending(ledger, [entry]);
    expect(day.jobs).toEqual([expect.objectContaining({ id: "job-1", business_date: "2026-11-30", status: "completed", fare: 165, working_minutes: 106.45 })]);
    expect(day.payments).toEqual([expect.objectContaining({ job_id: "job-1", amount: 165, received_on: "2026-11-30" })]);
    // Sent twice, after a match that didn't save, it's the same rows under the same keys.
    const again = jobEntry({ userId: "u1", pickup: "Monsey", destination: "JFK", fare: 165, date: "2026-11-30", paid: true, workingMinutes: 106.45 }, [], "job-1");
    expect(again.writes.map(write => write.row.source_key)).toEqual(entry.writes.map(write => write.row.source_key));
  });
});
