import { useEffect, useState, type RefObject } from "react";
import { GlassLayer, type GlassOptics } from "./liquid-glass/glass-layer";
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

/**
 * A sheet's glass: frosted, with the rim bending what lies behind the sheet, as iOS 26's sheets. It fills the
 * sheet from behind its content, takes the sheet's background colour as its tint, and leaves the sheet's own
 * content out of what it bends. It comes in once the sheet has slid up and goes as it closes, so the page is
 * never pictured on every frame of the slide; the sheet's CSS frost shows meanwhile and looks the same.
 */
export function SheetGlass({ sheet, open }: { sheet: RefObject<HTMLDialogElement | null>; open: boolean }) {
  const solid = useSolidGlass() || glassOff();
  const [up, setUp] = useState(false);
  useEffect(() => {
    const dialog = sheet.current;
    if (!open || !dialog) return;
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setUp(true);
    };
    const ended = (event: TransitionEvent) => {
      if (event.target === dialog && event.propertyName === "translate") show();
    };
    dialog.addEventListener("transitionend", ended);
    // A sheet that doesn't slide (reduced motion, or already open) sends no transitionend.
    const timer = window.setTimeout(show, 450);
    return () => {
      dialog.removeEventListener("transitionend", ended);
      window.clearTimeout(timer);
      setUp(false);
    };
  }, [open, sheet]);
  if (solid || !open || !up) return null;
  return (
    <div aria-hidden="true" data-glass-host="" className="sheet-glass pointer-events-none absolute inset-0 rounded-[inherit] [--glass-tint:var(--sys-bg)]">
      <GlassLayer material="clear" tint={SHEET_TINT} blur={SHEET_BLUR} swell={false} pull={false} except=".sheet-scroll" optics={SHEET_OPTICS} />
    </div>
  );
}

/** Glass Card's optics (a rim that pulls the backdrop in, no colour split or light), with a hairline on dark glass. */
const SHEET_OPTICS: GlassOptics = {
  bendMode: "radial", frostMix: 1, frostEdge: 1, saturation: 1.5, refraction: 1, bendDepth: 0.7, bendCurve: 12,
  dispersion: 0, magnify: 0, light: 0, cursorLight: false, shadow: 0,
  borderColor: "#000000", borderAlpha: 0, borderWidth: 0.95, outlineColor: "#000000", outlineAlpha: 0, outlineWidth: 0.1,
  dark: { tint: 0.72, borderColor: "#ffffff", borderAlpha: 0.3, outlineColor: "#000000", outlineAlpha: 0.17 },
};
const SHEET_TINT = 0.82;
const SHEET_BLUR = 6;

// The page behind a sheet stands still while the sheet's list scrolls, so no glass needs to hear that scroll:
// each glass on screen would picture the page again on it, a stutter every 120 ms in the scroll. Registered when
// this module loads, before any glass mounts, so it runs ahead of the glass's own listeners. No other code in
// the app listens for scroll inside a sheet.
if (typeof window !== "undefined") window.addEventListener("scroll", event => {
  if (event.target instanceof Element && event.target.classList.contains("sheet-scroll")) event.stopImmediatePropagation();
}, { capture: true, passive: true });

/** How much white (black in dark mode) covers what clear glass shows, and how much it frosts it, in px. */
const CLEAR_TINT = 0.7;
const CLEAR_BLUR = 4;

/** Keeps every control's CSS look where the behaviour tests ask (they run without the glass). */
const glassOff = () => window.__noGlass === true;
