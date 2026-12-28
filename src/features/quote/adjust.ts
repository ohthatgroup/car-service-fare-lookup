import type { CustomPrice, Extras } from "../pricing";
import { NO_EXTRAS } from "../pricing";
import type { PartEdits } from "../fares";

/** What the driver changed on a quote: their own base price, waiting and extra charges. */
export type Adjustments = {
  customPrice: CustomPrice | null;
  extras: Extras;
  /** Show the price breakdown on the shared link, not only the total. */
  shareBreakdown: boolean;
  /** The Tolls line says Both ways: a calculated one-way price counts the drive back's tolls too. */
  returnTolls?: boolean;
  /** Numbers typed over a calculated price's own: its base, miles, rates and tolls. */
  parts?: PartEdits;
  /** The mini van addition typed for this quote. */
  vanAmount?: number;
};

export const NO_ADJUSTMENTS: Adjustments = { customPrice: null, extras: NO_EXTRAS, shareBreakdown: false };

