import type { CustomPrice, Extras } from "../pricing";
import { NO_EXTRAS } from "../pricing";
import type { PartEdits } from "../fares";
import type { AreaKey } from "../pricing";

export type Base = { name: string; address: string };
export type Bases = { start?: Base; end?: Base };

/** What the driver changed on a quote: their own base price, waiting and extra charges. */
export type Adjustments = {
  customPrice: CustomPrice | null;
  extras: Extras;
  /** Show the price breakdown on the shared link, not only the total. */
  shareBreakdown: boolean;
  /** The Tolls line says Both ways: a calculated one-way price counts the drive back's tolls too. */
  returnTolls?: boolean;
  /** The area picked for a Borough Park trip's calculated price, null for every other town's rates; left out, it's found from the drive. */
  area?: AreaKey | null;
  /** Numbers typed over a calculated price's own: its base, miles, rates and tolls. */
  parts?: PartEdits;
  /** Where the driver sets out from and ends, for the empty drives on the Map: their own costs, never the price. */
  bases?: Bases;
  /** The mini van addition typed for this quote. */
  vanAmount?: number;
};

export const NO_ADJUSTMENTS: Adjustments = { customPrice: null, extras: NO_EXTRAS, shareBreakdown: false };


/** The drive out to the pickup and back from the drop-off, kept as named charges so links and the breakdown show them. */
export const DRIVE_OUT = "Drive out";
export const DRIVE_BACK = "Drive back";

/** A base set, or taken off. A charge for that drive was for the base it had, so it goes off with it. */
export function withBase(adjust: Adjustments, end: keyof Bases, base: Base | null): Adjustments {
  const charge = end === "start" ? DRIVE_OUT : DRIVE_BACK;
  return {
    ...adjust,
    bases: { ...adjust.bases, [end]: base ?? undefined },
    extras: { ...adjust.extras, addons: adjust.extras.addons.filter(addon => addon.name !== charge) },
  };
}
