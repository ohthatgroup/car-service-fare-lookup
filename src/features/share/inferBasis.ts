import { plainPrice } from "../../lib/money";
import type { Catalog } from "../fares";
import { airportFee, MINIVAN, miniVanAddition, type QuoteLine } from "../pricing";
import type { PublicFare } from "./publicFare";

type Basis = NonNullable<PublicFare["basis"]>;

/**
 * A fare shared before fares said where their price came from (or from a copy of the app that was open
 * before that change) still gets a breakdown: the route is looked up in today's price list. Its source is
 * shown only when the shared price still adds up from that list; otherwise the price is the driver's own,
 * since an old link can't tell an add-on from a price that has changed since.
 */
export function inferBasis(fare: PublicFare, catalog: Catalog | undefined): Basis | null {
  if (fare.basis) return fare.basis;
  const total = plainPrice(fare.amount);
  if (!catalog || total == null) return null;
  const lines = (fare.lines ?? []).filter(line => line.label !== "List price");
  // With the add-ons shared, the list price is the total less them; without, it is the whole total.
  const added = lines.filter(line => line.label !== "Base fare" && line.label !== "Zone fare").reduce((sum, line) => sum + line.amount, 0);
  const listed = (price: number | null) => price != null && Math.abs(price + added - total) < 0.005;
  const own: Basis = { source: "custom" };

  const zone = zoneOf(fare, catalog);
  if (zone !== undefined) return listed(zone) ? { source: "zone", price: zone } : own;

  if (!fare.from || !fare.to) return own;
  const match = catalog.findFare(fare.from, fare.to);
  if (!match) return own;
  const row = match.fare;
  const price = plainPrice(fare.round ? row.round_trip : row.price);
  if (!listed(price)) return own;
  if (row.origin === "formula") {
    return { source: "formula", price, oneWay: plainPrice(row.price), miles: row.miles, minutes: row.minutes, tolls: row.tolls };
  }
  return { source: row.origin === "community" ? "community" : "sheet", price };
}

/** A zone fare is shared as "<zone label> · <row> × <column>" from its base. */
function zoneOf(fare: PublicFare, catalog: Catalog): number | null | undefined {
  const [label, cell] = (fare.to ?? "").split(" · ");
  const base = label && cell ? catalog.zoneBaseOf(label) : undefined;
  const grid = base ? catalog.gridFor(base) : null;
  if (!grid || !cell) return undefined;
  const [row, col] = cell.split(" × ");
  return row && col ? plainPrice(grid.price(row, col)) : null;
}

/**
 * A link shared without its lines still names what was added to the price: the larger vehicle or the airport
 * pickup when the difference is exactly what the price list adds for them on this route, else the driver's add-ons.
 */
export function inferAddOns(fare: PublicFare, basis: Basis | null, catalog: Catalog | undefined): QuoteLine[] | null {
  if (fare.lines?.length || !catalog || !basis || basis.price == null) return null;
  const total = plainPrice(fare.amount);
  if (total == null) return null;
  const gap = Math.round((total - basis.price) * 100) / 100;
  if (gap <= 0) return null;
  const match = fare.from && fare.to && basis.source !== "zone" ? catalog.findFare(fare.from, fare.to) : null;
  const rule = match ? catalog.rulesByBase.get(match.fare.from_place) : undefined;
  const minivan = match ? miniVanAddition(plainPrice(match.fare.price), rule, fare.round ? "round" : "oneway") : null;
  const airport = match && match.fare.category === "Airports" && match.reversed ? airportFee(rule) : null;
  const options: QuoteLine[][] = [
    ...(minivan != null ? [[{ label: MINIVAN, amount: minivan }]] : []),
    ...(airport != null ? [[{ label: "Airport pickup", amount: airport }]] : []),
    ...(minivan != null && airport != null ? [[{ label: "Airport pickup", amount: airport }, { label: MINIVAN, amount: minivan }]] : []),
  ];
  const named = options.find(lines => Math.abs(lines.reduce((sum, line) => sum + line.amount, 0) - gap) < 0.005);
  return named ?? [{ label: "Driver's add-ons", amount: gap }];
}
