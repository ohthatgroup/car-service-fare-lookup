import { describe, expect, it } from "vitest";
import { busy } from "../../src/app/busy";

const body = { matches: () => false };
const page = (sheetOpen: boolean, active: { matches: (selectors: string) => boolean } | null) => ({
  querySelector: (selectors: string) => (selectors === "dialog[open]" && sheetOpen ? {} : null),
  activeElement: active,
  body,
});
const field = { matches: (selectors: string) => selectors.includes("input") };
const button = { matches: () => false };

describe("busy", () => {
  it("holds an update while a sheet is open or a field is being typed in", () => {
    expect(busy(page(true, body))).toBe(true);
    expect(busy(page(false, field))).toBe(true);
  });

  it("lets it through on a plain screen", () => {
    expect(busy(page(false, body))).toBe(false);
    expect(busy(page(false, button))).toBe(false);
    expect(busy(page(false, null))).toBe(false);
  });
});
