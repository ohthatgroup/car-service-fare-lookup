import { useId, type ReactNode } from "react";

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
    <div role="radiogroup" aria-label={label} className="m-2 grid auto-cols-fr grid-flow-col rounded-[9px] bg-fill p-0.5">
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className="min-h-8 rounded-[7px] text-footnote font-medium aria-checked:bg-segment aria-checked:shadow-sm"
        >
          {option.label}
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
