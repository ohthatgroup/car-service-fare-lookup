import { useEffect, useId, useRef, type ReactNode } from "react";

type SheetProps = { open: boolean; onClose: () => void; title: string; children: ReactNode; trailing?: ReactNode };

/** A bottom sheet built on the native modal dialog: focus is trapped, Escape and the backdrop close it. */
export function Sheet({ open, onClose, title, children, trailing }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={event => { if (event.target === ref.current) onClose(); }}
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="mx-auto mt-1.5 h-1.5 w-9 rounded-full bg-label-3" aria-hidden="true" />
        <div className="flex min-h-tap items-center gap-2 px-4 pt-1">
          <button type="button" onClick={onClose} className="min-h-tap min-w-tap text-left text-tint">Cancel</button>
          <h2 id={titleId} className="flex-1 truncate text-center text-headline font-semibold">{title}</h2>
          <span className="min-w-tap text-right">{trailing}</span>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+1rem)]">{children}</div>
      </div>
    </dialog>
  );
}
