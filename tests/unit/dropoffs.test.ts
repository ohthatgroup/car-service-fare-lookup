import { expect, test } from "vitest";
import { buildCatalog, CatalogData } from "../../src/features/fares";
import { dropoffGroups, REVERSE_GROUP } from "../../src/features/quote/dropoffs";
import catalogJson from "../fixtures/catalog.json";

const fixture = CatalogData.parse(catalogJson);
const row = (id: number, from: string, to: string, category: string, price: string) =>
  ({ id, from_place: from, to_place: to, category, price, round_trip: null, note: null, origin: "sheet" as const });

test("drop-offs keep the sheet's groups and printed prices", () => {
  const groups = dropoffGroups(buildCatalog(fixture), "Borough Park");
  expect(groups.map(group => group.title)).toEqual(["Airports", "Brooklyn", "Long Distance", "Catskills"]);
  expect(groups[0]?.rows).toEqual([{ place: "JFK", price: "$85" }, { place: "Islip", price: "$135" }]);
});

test("a stop priced both ways shows once, under its own sheet group", () => {
  const catalog = buildCatalog({
    ...fixture,
    fares: [...fixture.fares, row(99, "Lakewood", "Borough Park", "Brooklyn", "$195.00"), row(100, "Monroe", "Borough Park", "Brooklyn", "$185.00")],
  });
  const groups = dropoffGroups(catalog, "Borough Park");
  const places = groups.flatMap(group => group.rows.map(entry => entry.place));
  expect(places.filter(place => place === "Lakewood")).toHaveLength(1);
  expect(groups.find(group => group.title === "Long Distance")?.rows.map(entry => entry.place)).toContain("Lakewood");
  expect(groups.find(group => group.title === REVERSE_GROUP)?.rows).toEqual([{ place: "Monroe", price: "$185" }]);
});
