import { useState } from "react";
import { money } from "../../lib/money";
import { Close, MoneyField, Row, Section, Segmented, Sheet, Stepper, SwitchRow } from "../../ui";
import type { Addon, PriceKey, Wait } from "../pricing";
import type { Adjustments } from "./adjust";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Which price the custom price replaces: the sheet's one way or round trip, the zone fare, or your rate. */
  trip: PriceKey;
  listPrice: number | null;
  /** What the replaced price is called under the field: "Fare sheet price", "Your rate". */
  listLabel: string;
  total: string;
  /** For the owner: what the total leaves per hour after gas, car recovery and time. */
  perHour?: number | null;
  hasBreakdown: boolean;
  value: Adjustments;
  onChange: (value: Adjustments) => void;
};

const PRICE_LABEL: Record<PriceKey, string> = { oneway: "One way", round: "Round trip", zone: "Zone fare", "rate-oneway": "One way", "rate-round": "Round trip" };

/** Change the quote before sending it: the driver's own price, waiting time and extra charges. */
export function AdjustSheet({ open, onClose, trip, listPrice, listLabel, total, perHour, hasBreakdown, value, onChange }: Props) {
  const custom = value.customPrice?.trip === trip ? value.customPrice.price : null;
  const [resets, setResets] = useState(0);
  const wait = value.extras.wait;
  const setWait = (next: Partial<Wait>) => onChange({ ...value, extras: { ...value.extras, wait: { ...wait, ...next } } });
  const setAddons = (addons: Addon[]) => onChange({ ...value, extras: { ...value.extras, addons } });
  const setPrice = (price: number) =>
    onChange({ ...value, customPrice: price > 0 && price !== listPrice ? { trip, price } : null });
  const waitAmount = parseFloat(wait.amount);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Adjust price"
      trailing={<button type="button" onClick={onClose} className="min-h-tap font-semibold text-tint">Done</button>}
    >
      <p className="mb-5 text-center">
        <span className="block text-footnote text-label-2">Total</span>
        <span className="font-rounded text-[2.5rem] leading-tight font-bold tabular-nums" aria-live="polite">{total}</span>
        {perHour != null ? (
          <span className="block text-subhead text-label-2 tabular-nums">Per hour <span className="font-semibold text-label">{money(perHour)}</span></span>
        ) : null}
      </p>

      <Section
        header="Price"
        footer={listPrice != null ? (
          <>
            {listLabel} {money(listPrice)}
            {custom != null ? <> · <button type="button" className="text-tint" onClick={() => { onChange({ ...value, customPrice: null }); setResets(count => count + 1); }}>Use it</button></> : null}
          </>
        ) : undefined}
      >
        <PriceField key={trip + ":" + resets} label={PRICE_LABEL[trip]} initial={custom ?? listPrice} onChange={setPrice} />
      </Section>

      <Section
        header="Waiting"
        footer={waitAmount > 0 && wait.unit === "hour" ? `${wait.hours} hr × ${money(waitAmount)} = ${money(waitAmount * wait.hours)}` : undefined}
      >
        <Segmented
          label="How waiting is charged"
          value={wait.unit}
          options={[{ value: "hour", label: "Per hour" }, { value: "once", label: "Flat" }]}
          onChange={unit => setWait({ unit })}
        />
        <MoneyField label={wait.unit === "hour" ? "Rate per hour" : "Amount"} placeholder="None" value={wait.amount} onChange={amount => setWait({ amount })} />
        {wait.unit === "hour" ? (
          <Stepper label="Hours" value={wait.hours} display={wait.hours + (wait.hours === 1 ? " hr" : " hrs")} min={1} max={24} step={0.5} onChange={hours => setWait({ hours })} />
        ) : null}
      </Section>

      <Section header="Extra charges">
        {value.extras.addons.map((addon, index) => (
          <div key={index} className="flex min-h-tap items-center gap-2 pl-4 pr-1">
            <input
              aria-label={"Charge " + (index + 1) + " name"}
              placeholder="Name"
              value={addon.name}
              onChange={event => setAddons(value.extras.addons.map((item, i) => (i === index ? { ...item, name: event.target.value } : item)))}
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-label-3"
            />
            <span className="text-label-2" aria-hidden="true">$</span>
            <input
              aria-label={"Charge " + (index + 1) + " amount"}
              inputMode="decimal"
              placeholder="0"
              value={addon.amount}
              onChange={event => setAddons(value.extras.addons.map((item, i) => (i === index ? { ...item, amount: event.target.value.replace(/[^\d.]/g, "") } : item)))}
              className="w-20 bg-transparent text-right tabular-nums outline-none placeholder:text-label-3"
            />
            <button type="button" aria-label={"Remove charge " + (index + 1)} onClick={() => setAddons(value.extras.addons.filter((_, i) => i !== index))} className="grid size-tap place-items-center text-label-3">
              <Close className="size-4" />
            </button>
          </div>
        ))}
        <Row label="Add a charge" tint onClick={() => setAddons([...value.extras.addons, { name: "", amount: "" }])} />
      </Section>

      {hasBreakdown ? (
        <Section>
          <SwitchRow label="Show the breakdown on links" checked={value.shareBreakdown} onChange={shareBreakdown => onChange({ ...value, shareBreakdown })} />
        </Section>
      ) : null}
    </Sheet>
  );
}

/** Holds what's typed ("85.") while the quote uses the number. Remounts when the price is reset. */
function PriceField({ label, initial, onChange }: { label: string; initial: number | null; onChange: (price: number) => void }) {
  const [text, setText] = useState(initial != null ? String(initial) : "");
  return (
    <MoneyField
      label={label}
      value={text}
      onChange={next => {
        setText(next);
        onChange(parseFloat(next) || 0);
      }}
    />
  );
}
