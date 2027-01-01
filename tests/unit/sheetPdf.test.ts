import { describe, expect, it } from "vitest";
import { sheetPdfFor } from "../../src/features/share/sheetPdf";
import { BOROUGH_PARK_SHEET_PDF, PRICE_SHEET_PDF } from "../../src/lib/config";

describe("the printed sheet behind a price", () => {
  it("is the 2027 sheet for Borough Park, either way round", () => {
    expect(sheetPdfFor("Borough Park", "JFK")).toBe(BOROUGH_PARK_SHEET_PDF);
    expect(sheetPdfFor("JFK", "Borough Park")).toBe(BOROUGH_PARK_SHEET_PDF);
    expect(sheetPdfFor("Borough Park", "Monsey")).toBe(BOROUGH_PARK_SHEET_PDF);
  });
  it("is the 2023 sheets for the other towns", () => {
    expect(sheetPdfFor("Monsey", "JFK")).toBe(PRICE_SHEET_PDF);
    expect(sheetPdfFor("Monsey", "Borough Park")).toBe(PRICE_SHEET_PDF);
    expect(sheetPdfFor(null, null)).toBe(PRICE_SHEET_PDF);
  });
});
