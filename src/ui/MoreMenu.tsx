import { useId, useRef, type MouseEvent, type ReactNode } from "react";
import { Glass } from "./Glass";
import { Checkmark, ChevronDown, Ellipsis } from "./icons";

export type MenuItem = { label: string; onSelect: () => void; detail?: string };

/**
 * A screen's one "More" button. Everything but the main action lives in the small glass menu it opens, so a
 * screen offers one thing at a time. Built on the browser's popover: a tap outside or Escape closes it.
 */
export function MoreMenu({ items, label = "More", below = false, icon, buttonClassName }: {
  items: MenuItem[]; label?: string; below?: boolean;
  /** In place of the ellipsis, such as a plus for a menu of things to add. */ icon?: ReactNode; buttonClassName?: string;
}) {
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
      <button type="button" popoverTarget={id} onClick={place} aria-label={label} aria-haspopup="menu" data-glass-host={buttonClassName ? "" : undefined}
        className={buttonClassName ?? (below ? "size-tap" : "size-12") + " grid shrink-0 place-items-center rounded-full text-tint transition-colors active:bg-fill"}>
        {icon ?? <Ellipsis className="size-6" />}
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} data-glass-host="" className={"more-menu glass rounded-2xl p-1" + (below ? " more-menu-below" : "")}>
        <Glass still />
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

/**
 * A title that opens a short list of choices, with a check on the one in use: the iOS pull-down that keeps
 * the choices out of sight until they're wanted. The list drops from under the title.
 */
export function PullDown<T extends string>({ label, title, value, options, onChange }: {
  label: string; title: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const place = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!menu.current) return;
    const width = 240;
    menu.current.style.top = box.bottom + 6 + "px";
    menu.current.style.left = Math.min(window.innerWidth - width - 8, Math.max(8, box.left + box.width / 2 - width / 2)) + "px";
  };
  return (
    <>
      <button type="button" popoverTarget={id} onClick={place} aria-label={label + ", " + title} aria-haspopup="menu"
        className="inline-flex min-h-tap min-w-0 max-w-full items-center gap-1 rounded-2xl px-2 font-semibold active:bg-fill">
        <span aria-live="polite" className="min-w-0 text-center text-balance wrap-anywhere">{title}</span>
        <ChevronDown className="w-3 shrink-0 text-tint" />
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} data-glass-host="" className="more-menu more-menu-pull glass w-60 rounded-2xl p-1">
        <Glass still />
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            role="menuitemradio"
            aria-checked={option.value === value}
            onClick={() => {
              menu.current?.hidePopover();
              if (option.value !== value) onChange(option.value);
            }}
            className="flex min-h-tap w-full items-center gap-3 rounded-xl px-4 text-left active:bg-fill"
          >
            <span className="flex-1">{option.label}</span>
            {option.value === value ? <Checkmark className="w-4 text-tint" /> : null}
          </button>
        ))}
      </div>
    </>
  );
}
