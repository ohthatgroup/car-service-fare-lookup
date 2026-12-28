import { useId, useRef, type MouseEvent, type ReactNode } from "react";
import { Checkmark, ChevronDown, Ellipsis } from "./icons";

/**
 * One item in a menu. `detail` is a second line under the label; `checked` makes it an on/off item with a
 * check when on; `danger` is for a removal; `group` starts a new group, set off by a thicker line.
 */
export type MenuItem = { label: string; onSelect: () => void; detail?: string; checked?: boolean; danger?: boolean; group?: boolean };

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
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className={"more-menu menu-material" + (below ? " more-menu-below" : "")}>
        {items.map((item, index) => {
          const checkable = items.some(other => other.checked !== undefined);
          return (
            <button
              key={item.label}
              type="button"
              role={item.checked !== undefined ? "menuitemcheckbox" : "menuitem"}
              aria-checked={item.checked}
              onClick={() => {
                menu.current?.hidePopover();
                item.onSelect();
              }}
              className={"menu-row" + (index > 0 ? (item.group ? " menu-row-group" : " menu-row-line") : "") + (item.danger ? " text-red" : "")}
            >
              {checkable ? <span className="grid w-4 shrink-0 place-items-center" aria-hidden="true">{item.checked ? <Checkmark className="w-3.5" /> : null}</span> : null}
              <span className="min-w-0 flex-1">
                <span className="block">{item.label}</span>
                {item.detail ? <span className="block text-subhead text-label-2 tabular-nums">{item.detail}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/**
 * A title that opens a short list of choices, with a check on the one in use: the iOS pull-down that keeps
 * the choices out of sight until they're wanted. The list drops from under the title.
 */
export function PullDown<T extends string>({ label, title, value, options, onChange }: {
  label: string; title: string; value: T; options: readonly { value: T; label: string; detail?: string }[]; onChange: (value: T) => void;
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
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className="more-menu more-menu-pull menu-material w-60">
        {options.map((option, index) => (
          <button
            key={option.value}
            type="button"
            role="menuitemradio"
            aria-checked={option.value === value}
            onClick={() => {
              menu.current?.hidePopover();
              if (option.value !== value) onChange(option.value);
            }}
            className={"menu-row" + (index > 0 ? " menu-row-line" : "")}
          >
            <span className="grid w-4 shrink-0 place-items-center" aria-hidden="true">{option.value === value ? <Checkmark className="w-3.5" /> : null}</span>
            <span className="flex-1">{option.label}</span>
            {option.detail ? <span className="text-label-2 tabular-nums">{option.detail}</span> : null}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * A list row that names a setting and shows its value; a tap drops down the choices with a check on the one in
 * use. Stands in for a segmented control, so the choices stay out of sight until they're wanted.
 */
export function PickerRow<T extends string>({ label, value, options, onChange, tint }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void; tint?: boolean;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const current = options.find(option => option.value === value)?.label ?? "";
  const place = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!menu.current) return;
    // Under the row, or over it when the row sits too low for the choices to fit below.
    const height = options.length * 45 + 2;
    const below = box.bottom + 4 + height <= window.innerHeight - 8;
    menu.current.style.top = below ? box.bottom + 4 + "px" : "auto";
    menu.current.style.bottom = below ? "auto" : window.innerHeight - box.top + 4 + "px";
    menu.current.style.transformOrigin = below ? "top right" : "bottom right";
    menu.current.style.right = Math.max(8, window.innerWidth - box.right + 8) + "px";
  };
  return (
    <>
      <button type="button" popoverTarget={id} onClick={place} aria-label={label + ", " + current} aria-haspopup="menu"
        className="flex min-h-tap w-full flex-wrap items-center gap-x-3 px-4 py-2 text-left active:bg-fill">
        {/* Neither the name nor the value breaks: where both don't fit side by side, the value goes under the name whole. */}
        <span className="min-w-0 flex-auto">{label}</span>
        <span className="ml-auto flex min-w-0 items-center gap-2">
          <span aria-live="polite" className={"min-w-0 text-right " + (tint ? "text-tint" : "text-label-2")}>{current}</span>
          <ChevronDown className={"w-3 shrink-0 " + (tint ? "text-tint" : "text-label-3")} />
        </span>
      </button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className="more-menu more-menu-below menu-material w-max min-w-56">
        {options.map((option, index) => (
          <button
            key={option.value}
            type="button"
            role="menuitemradio"
            aria-checked={option.value === value}
            onClick={() => {
              menu.current?.hidePopover();
              if (option.value !== value) onChange(option.value);
            }}
            className={"menu-row" + (index > 0 ? " menu-row-line" : "")}
          >
            <span className="grid w-4 shrink-0 place-items-center" aria-hidden="true">{option.value === value ? <Checkmark className="w-3.5" /> : null}</span>
            <span className="flex-1">{option.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** A list row that adds something: its words in the tint, and a tap drops down what can be added. */
export function AddMenuRow({ label, options }: { label: string; options: readonly { label: string; onSelect: () => void }[] }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const place = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!menu.current) return;
    // Under the row, or over it when the row sits too low for the choices to fit below.
    const height = options.length * 45 + 2;
    const below = box.bottom + 4 + height <= window.innerHeight - 8;
    menu.current.style.top = below ? box.bottom + 4 + "px" : "auto";
    menu.current.style.bottom = below ? "auto" : window.innerHeight - box.top + 4 + "px";
    menu.current.style.transformOrigin = below ? "top left" : "bottom left";
    menu.current.style.left = box.left + 8 + "px";
  };
  return (
    <>
      <button type="button" popoverTarget={id} onClick={place} aria-haspopup="menu" className="flex min-h-tap w-full items-center px-4 py-2.5 text-left text-tint active:bg-fill">{label}</button>
      <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className="more-menu more-menu-below menu-material w-56">
        {options.map((option, index) => (
          <button key={index} type="button" role="menuitem" onClick={() => { menu.current?.hidePopover(); option.onSelect(); }}
            className={"menu-row" + (index > 0 ? " menu-row-line" : "")}>
            <span className="min-w-0 flex-1 wrap-anywhere">{option.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
