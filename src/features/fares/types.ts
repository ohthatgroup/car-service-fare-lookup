import { z } from "zod";
import { AreaKey } from "../pricing";

export const FareRow = z.object({
  id: z.number(),
  from_place: z.string(),
  category: z.string(),
  to_place: z.string(),
  price: z.string(),
  round_trip: z.string().nullable(),
  note: z.string().nullable(),
  origin: z.string(),
  /** For a price worked out by the formula: Google Maps miles and minutes, and its tolls (sheet rows: out and back; a calculated price: the trip's own). */
  miles: z.number().nullish(),
  minutes: z.number().nullish(),
  tolls: z.number().nullish(),
  /** Of those tolls, the trip's own and the drive back's, where Google gave them apart. */
  tolls_out: z.number().nullish(),
  tolls_back: z.number().nullish(),
  /** A calculated Borough Park trip's pricing area, null when it's in none of them; left out on every other fare. */
  area: AreaKey.nullish(),
});
export type FareRow = z.infer<typeof FareRow>;

export const GridCell = z.object({
  base: z.string(),
  row_index: z.number(),
  row_label: z.string(),
  col_index: z.number(),
  col_label: z.string(),
  price: z.string(),
});
export type GridCell = z.infer<typeof GridCell>;

/** A bracket is [up to one-way price, one-way addition, optional round-trip addition]. */
export const MinivanBracket = z.tuple([z.number(), z.number()]).rest(z.number());

export const BaseRule = z.object({
  base: z.string(),
  airport_pickup_fee: z.number().nullable(),
  minivan_brackets: z.array(MinivanBracket).nullable(),
  grid_label: z.string().nullable(),
});
export type BaseRule = z.infer<typeof BaseRule>;

export const CatalogData = z.object({
  fares: z.array(FareRow),
  grid: z.array(GridCell),
  rules: z.array(BaseRule),
  /** The owner's pricing (Settings > Pricing); missing in a price list cached before it was kept. */
  pricing: z.unknown().optional(),
  /** When that pricing was saved, so an older cached copy never replaces it. */
  pricingAt: z.string().optional(),
});
export type CatalogData = z.infer<typeof CatalogData>;
