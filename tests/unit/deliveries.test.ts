import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { marksFromProgress, planFromPage } from "../../src/features/deliveries/legacy";
import { inRetryRound, nextStop, packagesOf, Plan, remainingStops, tally, type Mark } from "../../src/features/deliveries/plan";
import { reportCsv } from "../../src/features/deliveries/report";
import { withPending, type DeliveryOp } from "../../src/features/deliveries/store";

// A made-up copy of the first run's page: same layout, made-up people and stops.
const page = readFileSync("tests/fixtures/delivery-run-sample.html", "utf8");
const plan = planFromPage(page);
const AT = "2026-12-08T17:00:00.000Z";
const done = (...ids: number[]) => new Map(ids.map(id => [id, { packageId: id, status: "delivered", markedAt: AT } as Mark]));

describe("the first run's page", () => {
  test("reads into a plan: every stop in order, every package once, places in Brooklyn", () => {
    expect(Plan.safeParse(plan).success).toBe(true);
    expect(plan.stops.map(stop => stop.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const ids = packagesOf(plan).map(item => item.id);
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
    for (const stop of plan.stops) {
      expect(stop.at[0]).toBeGreaterThan(-74.05);
      expect(stop.at[0]).toBeLessThan(-73.85);
      expect(stop.at[1]).toBeGreaterThan(40.6);
      expect(stop.at[1]).toBeLessThan(40.75);
      expect(stop.leg?.length ?? 0).toBeLessThanOrEqual(40);
    }
    // A stop with two buildings names each package's building; a stop with one doesn't.
    const twoDoors = plan.stops.find(stop => new Set(stop.packages.map(item => item.door)).size > 1);
    expect(twoDoors?.packages.every(item => item.door)).toBe(true);
    expect(plan.stops[0]?.packages[0]?.door).toBeUndefined();
  });

  test("the phone's progress becomes marks: notes and times kept, unknown packages and bad entries left out", () => {
    const raw = JSON.stringify({
      done: [1, 2, 99],
      outcomes: {
        2: { status: "delivered", at: "2026-12-08T17:05:00.000Z", note: "" },
        6: { status: "missed", at: "2026-12-08T17:22:00.000Z", note: " No answer. ", photo: "0b6d1f3e-2c4a-4e8b-9f10-7a5c3d2e1b0a" },
        7: { status: "lost" },
        99: { status: "delivered" },
      },
    });
    const marks = marksFromProgress(raw, new Set(packagesOf(plan).map(item => item.id)), AT);
    expect(marks.map(({ mark }) => [mark.packageId, mark.status, mark.markedAt])).toEqual([[1, "delivered", AT], [2, "delivered", "2026-12-08T17:05:00.000Z"], [6, "missed", "2026-12-08T17:22:00.000Z"]]);
    expect(marks[2]?.mark.note).toBe("No answer.");
    expect(marks[2]?.photoKey).toBe("0b6d1f3e-2c4a-4e8b-9f10-7a5c3d2e1b0a");
    expect(marksFromProgress("{not json", new Set([1]), AT)).toEqual([]);
    expect(marksFromProgress(null, new Set([1]), AT)).toEqual([]);
  });
});

describe("the next stop", () => {
  const ids = (n: number) => plan.stops.find(stop => stop.n === n)?.packages.map(item => item.id) ?? [];

  test("starts at stop 1 and follows the plan", () => {
    expect(nextStop(plan, new Map(), null)?.n).toBe(1);
    expect(nextStop(plan, done(...ids(1), ...ids(2)), { n: 2, picked: false })?.n).toBe(3);
  });

  test("after a stop taken in order, the next one still to do after it, then back to any skipped", () => {
    const marks = done(...ids(1), ...ids(3), ...ids(4));
    expect(nextStop(plan, marks, { n: 4, picked: false })?.n).toBe(5);
    const allButTwo = done(...packagesOf(plan).map(item => item.id).filter(id => !ids(2).includes(id)));
    expect(nextStop(plan, allButTwo, { n: 8, picked: false })?.n).toBe(2);
  });

  test("after a stop picked out of order, the closest one still to do", () => {
    const marks = done(...ids(1), ...ids(7));
    const next = nextStop(plan, marks, { n: 7, picked: true });
    const seven = plan.stops.find(stop => stop.n === 7);
    const left = remainingStops(plan, marks);
    const dist = (a: number[], b: number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0));
    const closest = left.reduce((best, stop) => (dist(stop.at, seven?.at ?? []) < dist(best.at, seven?.at ?? []) ? stop : best));
    expect(next?.n).toBe(closest.n);
  });

  test("packages set to try again come back once everything else is marked", () => {
    const all = packagesOf(plan).map(item => item.id);
    const marks = done(...all);
    const [first] = ids(5);
    marks.set(first ?? 0, { packageId: first ?? 0, status: "missed", retry: true, markedAt: AT });
    expect(inRetryRound(plan, marks)).toBe(true);
    expect(remainingStops(plan, marks).map(stop => stop.n)).toEqual([5]);
    marks.set(first ?? 0, { packageId: first ?? 0, status: "missed", retry: false, markedAt: AT });
    expect(nextStop(plan, marks, { n: 5, picked: false })).toBeNull();
    expect(tally(plan, marks)).toMatchObject({ total: 14, marked: 14, delivered: 13, missed: 1 });
  });
});

describe("marks on the phone", () => {
  test("changes still waiting lie over what the database has, in order", () => {
    const saved: Mark[] = [{ packageId: 1, status: "delivered", markedAt: AT }, { packageId: 2, status: "missed", hasPhoto: true, markedAt: AT }];
    const ops: DeliveryOp[] = [
      { kind: "mark", runId: "r", mark: { packageId: 3, status: "delivered", markedAt: AT } },
      { kind: "unmark", runId: "r", packageId: 1 },
      { kind: "mark", runId: "r", mark: { packageId: 2, status: "missed", note: "Gate", markedAt: AT } },
      { kind: "mark", runId: "other", mark: { packageId: 4, status: "delivered", markedAt: AT } },
    ];
    const marks = withPending(saved, ops, "r");
    expect([...marks.keys()].sort()).toEqual([2, 3]);
    // Marking again without a new photo keeps the one saved.
    expect(marks.get(2)).toMatchObject({ note: "Gate", hasPhoto: true });
    expect(withPending(saved, [...ops, { kind: "clear", runId: "r" }], "r").size).toBe(0);
  });

  test("the CSV lists every package with its result, and keeps a note that looks like a formula as text", () => {
    const marks = done(1);
    marks.set(2, { packageId: 2, status: "missed", reason: "No answer", note: "=SUM(A1)", markedAt: AT });
    const lines = reportCsv(plan, marks).replace(/^\uFEFF/, "").split("\r\n");
    expect(lines[0]).toBe('"Stop","Name","Address","Result","Reason","Note","Time"');
    expect(lines).toHaveLength(15);
    expect(lines[2]).toContain('"Not delivered","No answer","\'=SUM(A1)"');
  });
});

describe("drop-off photos in the report", () => {
  const jpeg = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCOiiivmj7A/9k="), ch => ch.charCodeAt(0));

  test("reads a photo's size and draws it into the PDF", async () => {
    const { embedFont, jpegSize, PdfDoc } = await import("../../src/lib/pdf");
    const { parseTtf } = await import("../../src/lib/ttf");
    expect(jpegSize(jpeg)).toEqual({ width: 4, height: 3 });
    expect(jpegSize(new Uint8Array([1, 2, 3]))).toBeNull();
    const font = await embedFont(parseTtf(new Uint8Array(readFileSync("api/_fonts/Geist-Medium.ttf")), "Geist-Medium"));
    const doc = new PdfDoc({ regular: font });
    const picture = doc.jpeg(jpeg);
    expect(picture).toMatchObject({ name: "Im1", width: 4, height: 3 });
    doc.page().image("Im1", 40, 40, 120, 90);
    const text = new TextDecoder("latin1").decode(doc.bytes());
    expect(text).toContain("/XObject << /Im1");
    expect(text).toContain("/Filter /DCTDecode");
    expect(text).toContain("/Im1 Do");
  });
});

test("the real run page, whose scripts end on a new line, reads the same", () => {
  const spaced = page.replaceAll(";</script>", ";\n</script>").replaceAll("window.RUN_MAP=", "window.RUN_MAP = ");
  expect(planFromPage(spaced)).toEqual(plan);
});
