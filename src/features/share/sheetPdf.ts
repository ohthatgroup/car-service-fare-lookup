import { BOROUGH_PARK_SHEET_PDF, PRICE_SHEET_PDF } from "../../lib/config";

const BOROUGH_PARK = "Borough Park";
/** Towns with a sheet of their own: a ride from one of them to Borough Park is priced on that town's sheet. */
const OTHER_TOWNS = new Set(["Williamsburg", "Monsey", "Monroe", "Lakewood"]);

/** The printed sheet a route's price is on: Borough Park's own, or the May 2023 sheets for the other towns. */
export function sheetPdfFor(from: string | null | undefined, to: string | null | undefined): string {
  if (from === BOROUGH_PARK) return BOROUGH_PARK_SHEET_PDF;
  return to === BOROUGH_PARK && from && !OTHER_TOWNS.has(from) ? BOROUGH_PARK_SHEET_PDF : PRICE_SHEET_PDF;
}
