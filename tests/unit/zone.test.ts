import { expect, test } from "vitest";
import { buildCatalog, CatalogData } from "../../src/features/fares";
import { NO_EXTRAS, zoneQuote } from "../../src/features/pricing";
import catalogJson from "../fixtures/catalog.json";

const catalog = buildCatalog(CatalogData.parse(catalogJson));

test("the zone grid keeps sheet order and prices", () => {
  const grid = catalog.gridFor("Borough Park");
  expect(grid?.rows).toEqual(["McDonald, 2, 3, 4, 5", "34, 35, Flatbush av."]);
  expect(grid?.cols).toEqual(["Church~H", "I/J/K/L", "S/T"]);
  expect(grid?.price("34, 35, Flatbush av.", "S/T")).toBe("$35.00");
  expect(catalog.zoneLabel("Borough Park")).toBe("Flatbush zone fare");
  expect(catalog.zoneBaseOf("Flatbush zone fare")).toBe("Borough Park");
  expect(catalog.gridFor("Monsey")).toBeNull();
});

test("a zone quote adds a custom price and extras like a sheet quote", () => {
  expect(zoneQuote("$25.20", null, NO_EXTRAS)).toEqual({ complex: false, total: 25.2, lines: [{ label: "Zone fare", amount: 25.2 }] });
  expect(zoneQuote("$28.00", { trip: "zone", price: 30 }, { wait: { amount: "45", unit: "hour", hours: 1 }, addons: [], stops: { amount: "", count: 1 }, tolls: "" } )).toEqual({
    complex: false,
    total: 75,
    lines: [
      { label: "List price", amount: 28 },
      { label: "Zone fare", amount: 30 },
      { label: "Wait (1 hr × $45/hr)", amount: 45 },
    ],
  });
});
