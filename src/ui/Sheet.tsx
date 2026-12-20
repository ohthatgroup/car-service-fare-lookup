import { useEffect, useId, useRef, type ReactNode } from "react";
import { SheetGlass } from "./Glass";
import { Close } from "./icons";

type SheetProps = { open: boolean; onClose: () => void; title: string; children: ReactNode; trailing?: ReactNode; closeLabel?: string; fullscreen?: boolean; headerExtra?: ReactNode };

/** How a sheet slides up, as the CSS slides it down. */
const SHEET_SLIDE = { duration: 320, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };

const SLIDE_ID = "sheet-up";

/**
 * Slides an opened sheet up from below the screen, then says so (`sheet-shown`). Played as one animation rather than a
 * CSS @starting-style transition. It holds the top as it lands (`fill: "forwards"`) and lets go once it has landed:
 * WebKit drew a sheet back down when its slide ended without a fill, whether the slide was a transition, a CSS
 * animation or this one, and left it there until something else on the sheet changed.
 */
function slideUp(dialog: HTMLDialogElement) {
  const shown = () => dialog.dispatchEvent(new Event("sheet-shown"));
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof dialog.animate !== "function") return shown();
  const slide = dialog.animate([{ translate: "0 calc(100% + 1rem)" }, { translate: "0 0" }], { ...SHEET_SLIDE, fill: "forwards", id: SLIDE_ID });
  slide.finished.then(() => {
    slide.cancel();
    shown();
  }, () => {});
}

/** Lets go of a slide up still held as the sheet closes, so the CSS slide down isn't held back. */
function release(dialog: HTMLDialogElement | null) {
  for (const animation of dialog?.getAnimations() ?? []) if (animation.id === SLIDE_ID) animation.cancel();
}

/** A bottom sheet built on the native modal dialog: focus is trapped, Escape and the backdrop close it. */
export function Sheet({ open, onClose, title, children, trailing, closeLabel = "Cancel", fullscreen, headerExtra }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // A long name gets the full width under the buttons, rather than a narrow column between them.
  const long = title.length > 24;
  const heading = (className: string) => <h2 id={titleId} className={"text-center text-headline font-semibold text-balance wrap-anywhere " + className}>{title}</h2>;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.focus({ preventScroll: true });
      slideUp(dialog);
    }
    if (!open && dialog.open) {
      release(dialog);
      dialog.close();
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={"sheet" + (fullscreen ? " sheet-fullscreen" : "")}
      tabIndex={-1}
      aria-labelledby={titleId}
      // Escape closes the sheet itself: the slide up lets go first, so it slides down.
      onCancel={event => { if (event.target === event.currentTarget) release(ref.current); }}
      // React passes a sheet's close on to the sheets it sits in, so each answers only its own.
      onClose={event => { if (event.target === event.currentTarget) { release(ref.current); onClose(); } }}
      onClick={event => { if (event.target === ref.current) onClose(); }}
    >
      {/* Liquid Glass behind everything, once the sheet is up. */}
      {fullscreen ? null : <SheetGlass sheet={ref} open={open} />}
      {/* One scroll area, so the list slides under the frosted header as on iOS. */}
      <div className="sheet-scroll relative max-h-[inherit] overflow-y-auto overscroll-contain">
        <div className="material-bar sticky top-0 z-10 px-4 pt-3 pb-1">
          <div className="flex min-h-tap items-center gap-2">
            {/* The sheet can't be dragged, so it has no grabber; a round X closes it, as on iOS. */}
            <button type="button" onClick={onClose} aria-label={closeLabel} className="grid size-10 shrink-0 place-items-center rounded-full bg-fill text-label-2 active:opacity-70">
              <Close className="size-5" />
            </button>
            {long ? <span className="flex-1" /> : heading("min-w-0 flex-1")}
            <span className="flex min-w-10 items-center justify-end">{trailing}</span>
          </div>
          {long ? heading("px-2 pt-1 pb-1.5") : null}
          {headerExtra ? <div className="pt-3">{headerExtra}</div> : null}
        </div>
        <div className="px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+1rem)]">{children}</div>
      </div>
    </dialog>
  );
}
