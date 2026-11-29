import { useId, useRef } from "react";
import { Ellipsis } from "./icons";

export type MenuItem = { label: string; onSelect: () => void; detail?: string };

/**
 * A screen's one "More" button. Everything but the main action lives in the small glass menu it opens, so a
 * screen offers one thing at a time. Built on the browser's popover: a tap outside or Escape closes it.
 */
export function MoreMenu({ items, label = "More" }: { items: MenuItem[]; label?: string }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  if (!items.length) return null;
  return (
    <>
      <button type="button" popoverTarget={id} aria-label={label} aria-haspopup="menu" className="grid size-12 shrink-0 place-items-center rounded-full text-tint transition-colors active:bg-fill">
        <Ellipsis className="size-6" />
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className="more-menu glass rounded-2xl p-1">
        {items.map(item => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            onClick={() => {
              menu.current?.hidePopover();
              item.onSelect();
            }}
            className="flex min-h-tap w-full items-center gap-3 rounded-xl px-4 text-left active:bg-fill"
          >
            <span className="flex-1">{item.label}</span>
            {item.detail ? <span className="text-label-2 tabular-nums">{item.detail}</span> : null}
          </button>
        ))}
      </div>
    </>
  );
}
