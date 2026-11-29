import { expect, test } from "vitest";
import { amountSize, renderPreview } from "../../api/ogimg.mjs";

test("the link preview is a 1200 × 630 PNG", async () => {
  const png = Buffer.from(await renderPreview(new URLSearchParams({ a: "$145", r: "Borough Park → JFK", x: "Round trip · Mini van" })));
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("long prices get smaller so they fit on one line", () => {
  expect(amountSize("$85")).toBe(220);
  expect(amountSize("$20-$24")).toBeLessThan(220);
  expect(amountSize("Fare Lookup")).toBeGreaterThanOrEqual(80);
});
