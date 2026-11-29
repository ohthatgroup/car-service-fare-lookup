import { useEffect, useId, useRef, type ReactNode } from "react";

type SheetProps = { open: boolean; onClose: () => void; title: string; children: ReactNode; trailing?: ReactNode; closeLabel?: string };

/** A bottom sheet built on the native modal dialog: focus is trapped, Escape and the backdrop close it. */
export function Sheet({ open, onClose, title, children, trailing, closeLabel = "Cancel" }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.focus({ preventScroll: true });
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      tabIndex={-1}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={event => { if (event.target === ref.current) onClose(); }}
    >
      {/* One scroll area, so the list slides under the frosted header as on iOS. */}
      <div className="max-h-[inherit] overflow-y-auto overscroll-contain">
        <div className="material-bar sticky top-0 z-10 px-4 pb-1">
          <div className="mx-auto pt-1.5 pb-0.5"><div className="mx-auto h-1.5 w-9 rounded-full bg-label-3" aria-hidden="true" /></div>
          <div className="flex min-h-tap items-center gap-2">
            <button type="button" onClick={onClose} className="min-h-tap min-w-tap text-left text-tint">{closeLabel}</button>
            <h2 id={titleId} className="flex-1 truncate text-center text-headline font-semibold">{title}</h2>
            <span className="flex min-w-tap items-center justify-end">{trailing}</span>
          </div>
        </div>
        <div className="px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+1rem)]">{children}</div>
      </div>
    </dialog>
  );
}
