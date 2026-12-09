import { describe, expect, test } from "vitest";
import { parseCsv, reorder, rowsFromCsv, stopsFromRows } from "../../src/features/deliveries/newRun";
import { crossingsOf, orderStops } from "../../src/features/deliveries/optimize";
import type { LngLat, Mark, Plan } from "../../src/features/deliveries/plan";

describe("a run from a CSV", () => {
  test("reads quoted cells, any line ending and a byte-order mark", () => {
    expect(parseCsv("﻿Name,Address\r\n\"Katz, Moshe\",\"12 Lee Ave\"\r\n\nWeiss,\"5 \"\"B\"\" St\"")).toEqual([["Name", "Address"], ["Katz, Moshe", "12 Lee Ave"], ["Weiss", "5 \"B\" St"]]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  test("finds the columns by their headings and keeps the unit and phone", () => {
    const rows = rowsFromCsv(parseCsv("Customer Name,Phone,Street Address,Apt,City,State,Zip\nMoshe Katz,718-555-0101,12 Lee Ave,3B,Brooklyn,NY,11211\nChana Weiss,,5 Ross St Apt 2,,Brooklyn,NY,11211"));
    expect(rows).toEqual([
      { name: "Moshe Katz", query: "12 Lee Ave, Brooklyn, NY 11211", unit: "3B", phone: "718-555-0101" },
      { name: "Chana Weiss", query: "5 Ross St, Brooklyn, NY 11211", unit: "2" },
    ]);
  });

  test("with no headings, the column of street addresses is the address", () => {
    expect(rowsFromCsv(parseCsv("Moshe Katz,12 Lee Ave\nChana Weiss,5 Ross St"))).toEqual([
      { name: "Moshe Katz", query: "12 Lee Ave" },
      { name: "Chana Weiss", query: "5 Ross St" },
    ]);
    expect(rowsFromCsv(parseCsv("just,words\nno,numbers"))).toBeNull();
  });

  test("everyone at one building is one stop; addresses not found are left out", () => {
    const at: LngLat = [-73.96, 40.7];
    const stops = stopsFromRows(
      [{ name: "A", query: "12 Lee Ave", unit: "1" }, { name: "B", query: "12 Lee Ave", unit: "2" }, { name: "C", query: "nowhere" }, { name: "D", query: "5 Ross St" }],
      [{ at, label: "12 Lee Ave", place: "Brooklyn" }, { at, label: "12 Lee Ave", place: "Brooklyn" }, null, { at: [-73.95, 40.71], label: "5 Ross St", place: "Brooklyn" }],
    );
    expect(stops.map(stop => [stop.label, stop.packages.map(item => item.name)])).toEqual([["12 Lee Ave", ["A", "B"]], ["5 Ross St", ["D"]]]);
    expect(stops.flatMap(stop => stop.packages.map(item => item.id))).toEqual([1, 2, 3]);
  });
});

/** A grid of blocks, about 80 m apart, turned like Brooklyn's streets, listed in a scrambled order. */
function grid(): { points: LngLat[]; streets: string[] } {
  const points: LngLat[] = [];
  const streets: string[] = [];
  const turn = (29 * Math.PI) / 180;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      const x = col * 80, y = row * 160;
      const [e, n] = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
      points.push([-73.96 + e / 84300, 40.7 + n / 110540]);
      streets.push("Street " + row);
    }
  }
  const order = points.map((_, i) => (i * 17) % points.length);
  return { points: order.map(i => points[i] as LngLat), streets: order.map(i => streets[i] as string) };
}

describe("the order of the stops", () => {
  test("never crosses back over its own path, and works each street in one go", () => {
    const { points, streets } = grid();
    const order = orderStops({ points, streets, start: points[0] ?? null, budgetMs: 2000 });
    expect([...order].sort((a, b) => a - b)).toEqual(points.map((_, i) => i));
    expect(crossingsOf(points, order)).toBe(0);
    // Each street is entered once: a zigzag, not back and forth between streets.
    const visits = order.map(i => streets[i]).filter((street, k, list) => street !== list[k - 1]);
    expect(visits).toHaveLength(5);
  });

  test("a stop the driver chose goes first", () => {
    const { points, streets } = grid();
    expect(orderStops({ points, streets, first: 7, budgetMs: 500 })[0]).toBe(7);
  });

  test("re-ordering keeps the done stops in front and puts a picked stop next", async () => {
    const { points } = grid();
    const plan: Plan = { stops: points.slice(0, 8).map((at, i) => ({ n: i + 1, label: i + 1 + " Lee Ave", at, packages: [{ id: i + 1, name: "P" + i }] })) };
    const marks = new Map<number, Mark>([[1, { packageId: 1, status: "delivered", markedAt: "2026-12-08T17:00:00Z" }], [2, { packageId: 2, status: "delivered", markedAt: "2026-12-08T17:05:00Z" }]]);
    const next = await reorder(plan, marks, { first: plan.stops[6] ?? null });
    expect(next.stops.map(stop => stop.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(next.stops.slice(0, 3).map(stop => stop.packages[0]?.id)).toEqual([1, 2, 7]);
    expect(new Set(next.stops.map(stop => stop.packages[0]?.id)).size).toBe(8);
  });
});

test("a run with an end finishes at the stop nearest the end", () => {
  const { points, streets } = grid();
  const far = points.reduce((best, p) => (p[0] + p[1] > best[0] + best[1] ? p : best));
  const near = points.reduce((best, p) => (p[0] + p[1] < best[0] + best[1] ? p : best));
  const order = orderStops({ points, streets, start: near, end: [far[0] + 0.0004, far[1] + 0.0004], budgetMs: 1500 });
  expect(points[order[order.length - 1] as number]).toEqual(far);
  expect(points[order[0] as number]).toEqual(near);
});
