import { useId, useState } from "react";
import { WrapInput } from "./WrapInput";

/**
 * A text row in a grouped list that offers what's been typed before: as letters go in, the names that fit show as rows
 * under it, and a tap fills one in. A name not offered is kept as typed. Goes inside a Section.
 */
export function SuggestField({ label, value, onChange, suggest, placeholder }: {
  label: string; value: string; onChange: (value: string) => void;
  /** The names to offer for what's typed. */
  suggest: (typed: string) => string[];
  placeholder?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const offers = open ? suggest(value) : [];
  return (
    <>
      <div className="flex min-h-tap items-center gap-3 px-4 py-2">
        <label htmlFor={id} className="shrink-0">{label}</label>
        <WrapInput
          id={id}
          autoComplete="off"
          autoCapitalize="words"
          maxLength={120}
          placeholder={placeholder}
          value={value}
          onChange={typed => { onChange(typed); setOpen(true); }}
          onDone={() => setOpen(false)}
          className="min-w-0 flex-1 text-right"
        />
      </div>
      {offers.length ? (
        <div role="group" aria-label={label + " suggestions"} className="[&>*+*]:border-t [&>*+*]:border-separator/60">
          {offers.map(name => (
            <button key={name} type="button"
              // Keeps the keyboard up while a name is tapped.
              onPointerDown={event => event.preventDefault()}
              onClick={() => { onChange(name); setOpen(false); }}
              className="flex min-h-tap w-full items-center px-4 py-2.5 text-left text-tint wrap-anywhere active:bg-fill">
              {name}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
