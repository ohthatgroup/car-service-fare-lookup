import { afterEach, describe, expect, it, vi } from "vitest";
import handler from "../../api/report";
import { liveReportFrom } from "../../server/liveRentalReport";
import { Ledger } from "../../src/features/ledger/reportModel";
import { buildReport, pickedRange, type ReportRange } from "../../src/features/today/report";
import { snapshotOf, type SharedReport } from "../../src/features/today/sharedReportModel";

const rental = {
  id: "rental-1", starts_on: "2026-11-23", ends_before: "2026-12-21", fixed_cost: 2100,
  planned_hours: 140, hourly_goal: 40, vehicle_name: "Test car", repayment_required: true,
};
const range: ReportRange = { kind: "rental", start: "2026-11-23", end: "2026-12-20", rental };
const now = new Date("2026-12-16T15:00:00Z");
const before = new Date("2026-12-13T15:00:00Z");
const code = "a".repeat(32);
const makeJob = (id: string, fare: number, date: string, started_at?: string) => ({
  id, started_at, business_date: date, fare, destination: "JFK", pickup: "Brooklyn", status: "completed",
  review_state: "confirmed", working_minutes: 60, rental_id: rental.id, customer: id === "outside" ? "Not shared" : id === "late" ? "Other customer" : "Alice",
});
const ledger = Ledger.parse({ settings: {}, rentals: [rental], drives: [], jobs: [makeJob("old", 90, "2026-12-12")] });
const snapshot = snapshotOf(buildReport(range, ledger, "2026-12-13"), before);
const changed = Ledger.parse({
  ...ledger,
  jobs: [
    ...ledger.jobs, makeJob("new", 125, "2026-12-15"),
    makeJob("late", 50, "2026-12-21", "2026-12-21T06:30:00Z"),
    makeJob("outside", 999, "2026-12-21", "2026-12-21T10:00:00Z"),
  ],
  payments: [{ id: "p1", job_id: "old", received_on: "2026-12-14", amount: 90 }],
  expenses: [
    { id: "e1", job_id: null, business_date: "2026-12-15", category: "other", source: "rental_payment", amount: 150, review_state: "confirmed", notes: rental.id },
    { id: "e2", job_id: null, business_date: "2026-12-15", category: "other", source: "rental_payment", amount: 90, review_state: "confirmed", notes: "other-rental" },
  ],
});

describe("existing rental report links", () => {
  it("refreshes the same saved snapshot as earnings, payments and rental repayment change", () => {
    expect(snapshot.gross).toBe(90);
    const result = liveReportFrom({ snapshot, ledger: changed }, now);
    expect(result).toMatchObject({
      live: true, made: now.toISOString(), start: range.start, end: range.end, gross: 265,
      money: { paid: 90, cash: 90 }, rental: { paid: 150 },
    });
    expect((result as SharedReport | null)?.collect.map(row => row.due)).toEqual([50, 125]);
    expect(JSON.stringify(result)).not.toMatch(/outside|Not shared|other-rental/);
  });

  it("updates existing links for an exact named customer without adding anyone else's rides or payments", () => {
    const customerCopy = { ...snapshot, title: snapshot.title + " · Alice", rental: null };
    const result = liveReportFrom({ snapshot: customerCopy, ledger: changed }, now);
    expect(result).toMatchObject({ live: true, title: customerCopy.title, gross: 215, rental: null, money: { paid: 90, cash: 90 } });
    expect((result as SharedReport | null)?.collect.map(row => row.due)).toEqual([125]);
    expect(JSON.stringify(result)).not.toContain("Other customer");
  });

  it("uses the saved exact scope for new multi-customer links but leaves legacy counts frozen", () => {
    const counted = { ...snapshot, title: snapshot.title + " · 2 customers", rental: null };
    expect(liveReportFrom({ snapshot: counted, ledger: changed, customer_keys: ["Alice", "Other customer"] }, now)).toMatchObject({
      live: true, gross: 265, rental: null,
    });
    expect(liveReportFrom({ snapshot: counted, ledger: changed }, now)).toEqual({ ...counted, live: false });
    expect(liveReportFrom({ snapshot, ledger: changed, customer_keys: ["Alice"] }, now)).toEqual({ ...snapshot, live: false });
  });

  it("leaves non-rental links and truncated or unrecognized legacy names frozen", () => {
    const dayCopy = snapshotOf(buildReport(pickedRange("2026-12-12", "2026-12-12", ledger), ledger, "2026-12-13"), before);
    for (const saved of [
      dayCopy, { ...snapshot, title: snapshot.title + " · Unknown customer" },
      { ...snapshot, title: (snapshot.title + " · " + "x".repeat(120)).slice(0, 120) },
    ]) {
      expect(liveReportFrom({ snapshot: saved, ledger: changed }, now)).toEqual({ ...saved, live: false });
    }
  });

  it("does not broaden a link if the rental's dates were changed or are ambiguous", () => {
    const moved = { ...changed, rentals: [{ ...rental, ends_before: "2027-01-03" }] };
    const duplicate = { ...changed, rentals: [rental, { ...rental, id: "different-rental" }] };
    for (const data of [moved, duplicate, null]) {
      expect(liveReportFrom({ snapshot, ledger: data }, now)).toEqual({ ...snapshot, live: false });
    }
    expect(liveReportFrom(null, now)).toBeNull();
  });
});

function response() {
  const res = {
    setHeader: vi.fn(),
    status: vi.fn(() => res),
    send: vi.fn(),
    json: vi.fn(),
  };
  return res;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("public report endpoint", () => {
  it("returns only the share projection, bypasses caches, and forwards no viewer-supplied scope", async () => {
    vi.stubEnv("FARELOOKUP_REPORT_READ_KEY", "test-server-only");
    const fetcher = vi.fn(async () => Response.json({ snapshot, ledger: changed, private: "never sent" }));
    vi.stubGlobal("fetch", fetcher);
    const res = response();
    const query = { code, data: "1", user_id: "not-the-owner", start: "1900-01-01" };
    await handler({ method: "GET", headers: {}, query }, res);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ live: true, gross: 265 }));
    expect(res.json.mock.calls[0]?.[0]).not.toHaveProperty("ledger");
    expect(res.json.mock.calls[0]?.[0]).not.toHaveProperty("private");
    expect(res.json.mock.calls[0]?.[0]).not.toHaveProperty("customer_keys");
    expect(fetcher).toHaveBeenCalledWith(expect.stringContaining("fl_read_live_rental_report"), expect.objectContaining({
      body: JSON.stringify({ p_code: code }),
      headers: expect.objectContaining({ "X-FareLookup-Report-Key": "test-server-only" }),
    }));
  });

  it("does not fall back to a cached snapshot when a link is revoked", async () => {
    vi.stubEnv("FARELOOKUP_REPORT_READ_KEY", "test-server-only");
    const fetcher = vi.fn(async () => Response.json(null));
    vi.stubGlobal("fetch", fetcher);
    const res = response();
    await handler({ method: "GET", headers: {}, query: { code, data: "1" } }, res);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(null);
  });

  it("keeps the original timestamp when live reads are unavailable", async () => {
    vi.stubEnv("FARELOOKUP_REPORT_READ_KEY", "test-server-only");
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(snapshot));
    vi.stubGlobal("fetch", fetcher);
    const res = response();
    await handler({ method: "GET", headers: {}, query: { code, data: "1" } }, res);
    expect(res.json).toHaveBeenCalledWith({ ...snapshot, live: false });
  });
});
