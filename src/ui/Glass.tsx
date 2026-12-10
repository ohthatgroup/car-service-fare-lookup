import { GlassLayer } from "./liquid-glass/glass-layer";
import { GlassLens } from "./liquid-glass/glass-lens";
import { useSolidGlass } from "./LiquidLens";

/**
 * Liquid Glass UI's glass (github.com/bilalgursen/liquid-glass, MIT) on one floating control. Put it as the
 * first child of an element marked `data-glass-host`. The element keeps its own `.glass` or `.glass-tint` look
 * until the first frame draws, and for good where WebGL2 is missing or the phone asks for less transparency
 * or more contrast. One WebGL2 context draws every glass on the page, and only while something moves.
 * `still` keeps a bar or a menu from swelling under a finger; buttons swell, as on iOS 26.
 */
export function Glass({ tinted = false, still = false }: { tinted?: boolean; still?: boolean }) {
  const solid = useSolidGlass() || glassOff();
  return (
    <GlassLayer
      material={tinted ? "tinted" : "clear"}
      tint={tinted ? undefined : CLEAR_TINT}
      blur={tinted ? undefined : CLEAR_BLUR}
      swell={!still}
      pull={false}
      disabled={solid}
    />
  );
}

/**
 * The glass lens that travels to the chosen option of a radio group or tab list. The group is the glass host;
 * the chosen option holds an element marked `data-glass-highlight`, whose colour is the lens's.
 */
export function GlassSelection({ value }: { value: string | null }) {
  const solid = useSolidGlass() || glassOff();
  return <GlassLens value={value} disabled={solid} />;
}

/** How much white (black in dark mode) covers what clear glass shows, and how much it frosts it, in px. */
const CLEAR_TINT = 0.7;
const CLEAR_BLUR = 4;

/** `data-glass="off"` on the page keeps every control's CSS look (the behaviour tests set it). */
const glassOff = () => document.documentElement.dataset.glass === "off";
