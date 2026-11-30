import { expect, test } from "vitest";
import { buildCatalog, CatalogData } from "../../src/features/fares";
import catalogJson from "../fixtures/catalog.json";

const fixture = CatalogData.parse(catalogJson);
const row = (id: number, to: string) =>
  ({ id, from_place: "Borough Park", to_place: to, category: "Long distance", price: "$100.00", round_trip: null, note: null, origin: "sheet" as const });

test("after the price list's names are corrected, the old spellings still find them", () => {
  const catalog = buildCatalog({
    ...fixture,
    fares: [row(1, "Washington Heights"), row(2, "Palisades Mall"), row(3, "Kiryas Kasho (Bedford Hills NY)"), row(4, "Philadelphia (PHL)"), row(5, "Manhattan 36th–60th St")],
  });
  expect(catalog.resolvePlace("Washngtn Heights")).toBe("Washington Heights");
  expect(catalog.resolvePlace("Kasho")).toBe("Kiryas Kasho (Bedford Hills NY)");
  expect(catalog.resolvePlace("PHL")).toBe("Philadelphia (PHL)");
  expect(catalog.findFare("Borough Park", "Palisiades Mall")?.fare.id).toBe(2);
  expect(catalog.findFare("Borough Park", "Philadefiphia (PHL)")?.fare.id).toBe(4);
  expect(catalog.findFare("Borough Park", "E&W 36St. ~ 60St.")?.fare.id).toBe(5);
});
