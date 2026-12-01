// The rewrite must price every route exactly as the old app did. tests/fixtures/legacy-pricing.json holds the
// old app's own answers for tests/fixtures/catalog.json (see generate-legacy-pricing.cjs).
import { describe, expect, test } from "vitest";
import { buildCatalog, CatalogData } from "../../src/features/fares";
import { calcFare, MINIVAN, miniVanAddition, sheetOptions, sheetQuote, type CalcConfig, type Extras } from "../../src/features/pricing";
import { money, plainPrice, printedMoney } from "../../src/lib/money";
import catalogJson from "../fixtures/catalog.json";
import legacy from "../fixtures/legacy-pricing.json";

const catalog = buildCatalog(CatalogData.parse(catalogJson));
const ruleFor = (base: string) => catalog.rulesByBase.get(base);
/** The old app's "Mini van" line goes by its new name; its amount is unchanged. */
const renamed = <T extends { lines: { label: string; amount: number }[] }>(result: T): T =>
  ({ ...result, lines: result.lines.map(line => (line.label === "Mini van" ? { ...line, label: MINIVAN } : line)) });

describe("sheet quotes match the old app", () => {
  test.each(legacy.quotes.map(q => [`fare ${q.input.fareId} ${q.input.trip}${q.input.reversed ? " reversed" : ""}`, q] as const))(
    "%s",
    (_, { input, options, result }) => {
      const fare = catalog.fares.find(row => row.id === input.fareId);
      if (!fare) throw new Error("fixture fare missing");
      const match = { fare, reversed: input.reversed };
      const trip = input.trip as "oneway" | "round";
      expect(sheetOptions(match, ruleFor(fare.from_place), trip)).toEqual(options);
      const quote = sheetQuote(
        { match, trip, minivan: input.minivan, airport: input.airport,
          customPrice: input.customPrice as { trip: "oneway" | "round"; price: number } | null,
          extras: { wait: input.wait, addons: input.addons, stops: { amount: "", count: 1 }, tolls: "" } as Extras },
        ruleFor(fare.from_place),
      );
      expect(quote.complex ? { total: null, lines: [], complex: true, printed: quote.printed } : quote)
        .toEqual(result.complex ? result : renamed(result));
    },
  );
});

test("routes resolve through aliases and in either direction", () => {
  for (const { from, to, result } of legacy.findFare) {
    const match = catalog.findFare(from, to);
    expect(match ? { fareId: match.fare.id, reversed: match.reversed } : null, `${from} → ${to}`).toEqual(result);
  }
  for (const { name, result } of legacy.resolvePlace) expect(catalog.resolvePlace(name), name).toEqual(result);
});

test("bases and places keep the old order", () => {
  expect(catalog.topPlaces).toEqual(legacy.places.topPlaces);
  expect(catalog.places).toEqual(legacy.places.places);
});

test("mini van additions follow each base's brackets", () => {
  for (const { oneWay, base, trip, result } of legacy.miniVan) {
    expect(miniVanAddition(oneWay, ruleFor(base), trip as "oneway" | "round"), `${base} ${oneWay} ${trip}`).toEqual(result);
  }
});

test("money formatting matches the old app", () => {
  for (const row of legacy.money) {
    if ("money" in row) expect(money(row.value)).toBe(row.money);
    else {
      expect(plainPrice(row.price)).toBe(row.plain);
      expect(printedMoney(row.price)).toBe(row.printed);
    }
  }
});

test("calculated rates match the old app", () => {
  const cfgs = legacy.cfgs as Record<string, CalcConfig>;
  for (const { cfg, rental, trip, result } of legacy.calcFare) {
    const config = cfgs[cfg];
    if (!config) throw new Error("fixture config missing");
    const { endAtDropoff, ...input } = trip as typeof trip & { endAtDropoff: boolean };
    expect(calcFare(input as Parameters<typeof calcFare>[0], config, rental, endAtDropoff), JSON.stringify(trip)).toEqual(result);
  }
});
