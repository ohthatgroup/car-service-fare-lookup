import { z } from "zod";

/**
 * Quote state lives in the address, with the old app's parameter names, so links sent before the rewrite
 * (/?f=Borough+Park&t=JFK&trip=round&mv=1&ap=1, /?gf=Borough+Park&gr=…&gc=…) open the same price.
 */
export const QuoteSearch = z.object({
  f: z.string().max(250).optional().catch(undefined),
  t: z.string().max(250).optional().catch(undefined),
  trip: z.enum(["oneway", "round"]).optional().catch(undefined),
  mv: z.enum(["1", "0"]).optional().catch(undefined),
  ap: z.literal("1").optional().catch(undefined),
  gf: z.string().max(250).optional().catch(undefined),
  gr: z.string().max(250).optional().catch(undefined),
  gc: z.string().max(250).optional().catch(undefined),
  /** A fare a driver sent: /?view=shared&code=<32 hex>. */
  view: z.literal("shared").optional().catch(undefined),
  code: z.string().max(64).optional().catch(undefined),
});
export type QuoteSearch = z.infer<typeof QuoteSearch>;
