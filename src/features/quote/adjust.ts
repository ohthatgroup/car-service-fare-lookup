import type { CustomPrice, Extras } from "../pricing";
import { NO_EXTRAS } from "../pricing";

/** What the driver changed on a quote: their own base price, waiting and extra charges. */
export type Adjustments = {
  customPrice: CustomPrice | null;
  extras: Extras;
  /** Show the price breakdown on the shared link, not only the total. */
  shareBreakdown: boolean;
  /** The Tolls menu says Trip and return: a calculated one-way price counts the drive back's tolls too. */
  returnTolls?: boolean;
};

export const NO_ADJUSTMENTS: Adjustments = { customPrice: null, extras: NO_EXTRAS, shareBreakdown: false };

