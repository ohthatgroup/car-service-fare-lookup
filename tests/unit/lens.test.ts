import { expect, test } from "vitest";
import { lensMap } from "../../src/ui/lens";

const at = (map: Uint8ClampedArray, width: number, x: number, y: number) => [map[(y * width + x) * 4], map[(y * width + x) * 4 + 1]];

test("the middle of the glass doesn't bend", () => {
  const map = lensMap(200, 52, 26, 14);
  expect(at(map, 200, 100, 26)).toEqual([128, 128]);
});

test("near the rim the lens looks inward", () => {
  const map = lensMap(200, 52, 26, 14);
  const [topR, topG] = at(map, 200, 100, 1);
  expect(topR).toBe(128);
  expect(topG).toBeGreaterThan(200);
  const [bottomR, bottomG] = at(map, 200, 100, 50);
  expect(bottomR).toBe(128);
  expect(bottomG).toBeLessThan(60);
  // The rounded ends look in toward the centre of their curve.
  const [leftR] = at(map, 200, 1, 26);
  expect(leftR).toBeGreaterThan(200);
});
