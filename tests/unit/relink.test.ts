import { describe, expect, it } from "vitest";
import { DriveRow, JobRow } from "../../src/features/ledger";
import { relinkActuals } from "../../src/features/today/relink";

const job = (over: Partial<JobRow> = {}) => JobRow.parse({ id: "j1", business_date: "2026-11-26", pickup: "A", destination: "B", status: "completed", review_state: "confirmed",
  fare: 85, working_minutes: 55, waiting_minutes: 10, driving_minutes: 45, rental_id: null, rental_hourly_snapshot: null, drive_ids: ["d1"], ...over });
const drive = (id: string, over: Partial<DriveRow> = {}) => DriveRow.parse({ id, job_id: null, business_date: "2026-11-26", category: "passenger", source: "aximote", source_key: "csv:" + id,
  distance_mi: 5, duration_minutes: 15, ...over });

describe("moving a drive between jobs", () => {
  it("adds it and re-sums driving time from the drives, keeping waiting", () => {
    expect(relinkActuals(job(), [drive("d1", { duration_minutes: 45 }), drive("d2")], "d2", true))
      .toEqual({ fare: 85, driving: 60, waiting: 10, driveIds: ["d1", "d2"], paid: false });
  });

  it("takes it out of the job it leaves", () => {
    expect(relinkActuals(job({ drive_ids: ["d1", "d2"] }), [drive("d1", { duration_minutes: 45 }), drive("d2")], "d2", false)?.driveIds).toEqual(["d1"]);
  });

  it("adds up the drive times, Aximote's included, as matching does", () => {
    expect(relinkActuals(job(), [drive("d1", { duration_minutes: 45 }), drive("d2", { source_key: "api:v:2" })], "d2", true)?.driving).toBe(45 + (drive("d2", { source_key: "api:v:2" }).duration_minutes ?? 0));
  });

  it("does nothing when nothing changes or there's no fare", () => {
    expect(relinkActuals(job(), [drive("d1")], "d1", true)).toBeNull();
    expect(relinkActuals(job({ fare: null }), [drive("d1"), drive("d2")], "d2", true)).toBeNull();
  });
});
