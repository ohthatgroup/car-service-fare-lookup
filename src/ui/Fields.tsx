import { useId, useState, type ReactNode } from "react";
import { GlassSelection } from "./Glass";

/** A labelled money input in a list row: the label on the left, $ and the amount on the right. */
export function MoneyField({ label, value, onChange, placeholder = "0" }: {
  label: ReactNode; value: string; onChange: (value: string) => void; placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <label htmlFor={id} className="flex-1">{label}</label>
      <span className="text-label-2" aria-hidden="true">$</span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        placeholder={placeholder}
        value={value}
        onChange={event => onChange(cleanMoney(event.target.value))}
        className="w-24 bg-transparent text-right tabular-nums outline-none placeholder:text-label-3"
      />
    </div>
  );
}

/** Keeps digits and one decimal point, so a pasted "$1,050.00" becomes "1050.00". */
export function cleanMoney(text: string): string {
  const digits = text.replace(/[^\d.]/g, "");
  const [whole = "", ...rest] = digits.split(".");
  return rest.length ? whole + "." + rest.join("").slice(0, 2) : whole;
}

/** iOS segmented control, as a radio group. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} data-glass-host="" className="m-2 grid auto-cols-fr grid-flow-col rounded-[9px] bg-fill p-0.5">
      {/* A lens of Liquid Glass travels to the chosen option, and follows a finger dragged across. */}
      <GlassSelection value={value} />
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className="relative min-h-8 rounded-[7px] text-footnote font-medium"
        >
          {value === option.value ? <span aria-hidden="true" data-glass-highlight="" className="absolute inset-0 rounded-[7px] bg-segment shadow-sm [[data-glass-moving]_&]:opacity-0" /> : null}
          <span className="relative z-20">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/** A − value + stepper in a list row. */
export function Stepper({ label, value, display, min, max = Infinity, step, onChange }: {
  label: string; value: number; display: string; min: number; max?: number; step: number; onChange: (value: number) => void;
}) {
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <span className="flex-1">{label}</span>
      <span className="tabular-nums text-label-2" aria-live="polite">{display}</span>
      <div className="flex overflow-hidden rounded-[9px] bg-fill">
        <button type="button" aria-label={"Less " + label.toLowerCase()} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} className="grid h-8 w-11 place-items-center text-title2 leading-none disabled:text-label-3">−</button>
        <span className="my-1.5 w-px bg-separator/60" aria-hidden="true" />
        <button type="button" aria-label={"More " + label.toLowerCase()} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} className="grid h-8 w-11 place-items-center text-title2 leading-none disabled:text-label-3">+</button>
      </div>
    </div>
  );
}

/** A labelled number in a list row, with its unit after it ("mi", "min"). */
export function NumberField({ label, unit, value, onChange, placeholder = "0" }: {
  label: ReactNode; unit: string; value: string; onChange: (value: string) => void; placeholder?: string;
}) {
  const id = useId();
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <label htmlFor={id} className="flex-1">{label}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        placeholder={placeholder}
        value={value}
        onChange={event => onChange(cleanNumber(event.target.value))}
        className="w-20 bg-transparent text-right tabular-nums outline-none placeholder:text-label-3"
      />
      <span className="w-8 text-label-2" aria-hidden="true">{unit}</span>
    </div>
  );
}

/** Digits and one decimal point, up to three places (miles are kept to the thousandth). */
export function cleanNumber(text: string): string {
  const digits = text.replace(/[^\d.]/g, "");
  const [whole = "", ...rest] = digits.split(".");
  return rest.length ? whole + "." + rest.join("").slice(0, 3) : whole;
}

type Duration = { hours: string; minutes: string };

const tidyMinutes = (value: number) => String(Math.round(value * 10) / 10);

/** Total minutes as hours and minutes: 90 is 1 hr 30 min, 45 is 0 hr 45 min, nothing is empty. */
export function splitMinutes(total: string): Duration {
  const value = parseFloat(total);
  if (!(value > 0)) return { hours: "", minutes: total === "" ? "" : "0" };
  const hours = Math.floor(value / 60);
  return { hours: hours ? String(hours) : "", minutes: tidyMinutes(value - hours * 60) };
}

/** Hours and minutes back to total minutes, as text; both empty is empty. */
export function joinMinutes({ hours, minutes }: Duration): string {
  if (hours === "" && minutes === "") return "";
  return tidyMinutes((parseFloat(hours) || 0) * 60 + (parseFloat(minutes) || 0));
}

/**
 * A time in a list row, typed as hours and minutes. The value stays total minutes as text, as the minutes fields
 * before it; minutes over 60 roll into hours when the field is left.
 */
export function DurationField({ label, value, onChange }: { label: ReactNode; value: string; onChange: (minutes: string) => void }) {
  const id = useId();
  const [shown, setShown] = useState(() => ({ value, parts: splitMinutes(value) }));
  // A new value from outside (a drive picked, say) replaces what's shown; what was typed here stays as typed.
  if (value !== shown.value) setShown({ value, parts: splitMinutes(value) });
  const type = (parts: Duration) => {
    const total = joinMinutes(parts);
    setShown({ value: total, parts });
    onChange(total);
  };
  const tidy = () => setShown(current => ({ ...current, parts: splitMinutes(current.value) }));
  // Each part is a full 44 pt target, and tapping its unit focuses it too.
  const input = (part: keyof Duration, name: string) => (
    <input
      id={id + "-" + part}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint="done"
      aria-label={name}
      placeholder="0"
      value={shown.parts[part]}
      onChange={event => type({ ...shown.parts, [part]: cleanNumber(event.target.value) })}
      onBlur={tidy}
      className="min-h-tap w-11 bg-transparent text-right tabular-nums outline-none placeholder:text-label-3"
    />
  );
  return (
    <div role="group" aria-labelledby={id} className="flex min-h-tap items-center gap-1.5 px-4">
      <span id={id} className="flex-1">{label}</span>
      {input("hours", "Hours")}
      <label htmlFor={id + "-hours"} className="flex min-h-tap w-6 items-center text-label-2" aria-hidden="true">hr</label>
      {input("minutes", "Minutes")}
      <label htmlFor={id + "-minutes"} className="flex min-h-tap w-8 items-center text-label-2" aria-hidden="true">min</label>
    </div>
  );
}
