import { useId, useRef, type MouseEvent } from "react";
import { Ellipsis } from "./icons";

export type MenuItem = { label: string; onSelect: () => void; detail?: string };

/**
 * A screen's one "More" button. Everything but the main action lives in the small glass menu it opens, so a
 * screen offers one thing at a time. Built on the browser's popover: a tap outside or Escape closes it.
 */
export function MoreMenu({ items, label = "More", below = false }: { items: MenuItem[]; label?: string; below?: boolean }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  if (!items.length) return null;
  // In a sheet's header the menu drops down from the button instead of rising from the bottom bar.
  const place = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!below || !menu.current) return;
    menu.current.style.top = box.bottom + 6 + "px";
    menu.current.style.right = Math.max(8, window.innerWidth - box.right) + "px";
  };
  return (
    <>
      <button type="button" popoverTarget={id} onClick={place} aria-label={label} aria-haspopup="menu" className={(below ? "size-tap" : "size-12") + " grid shrink-0 place-items-center rounded-full text-tint transition-colors active:bg-fill"}>
        <Ellipsis className="size-6" />
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className={"more-menu glass rounded-2xl p-1" + (below ? " more-menu-below" : "")}>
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
