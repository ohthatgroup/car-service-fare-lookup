import { useState } from "react";
import { money } from "../../lib/money";
import { Close, MoneyField, Row, Section, Segmented, Sheet, Stepper, SwitchRow, WrapInput } from "../../ui";
import { type Addon, type PriceKey, type Stops, type Wait } from "../pricing";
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

/** The add-ons added as rows in this opening of the sheet. */
type Added = "toll" | "waiting" | "stops";

/**
 * Change the quote before sending it: the driver's own price, and the extra charges. Extra charges is
 * an action, not a row: it opens a bottom drawer with the options to add. Tapping one closes the drawer
 * and the charge appears below in this sheet, edited in place like the other lines. Set to 0 and the row
 * is gone the next time the sheet opens.
 */
export function AdjustSheet({ open, onClose, trip, listPrice, listLabel, total, perHour, hasBreakdown, value, onChange }: Props) {
  const custom = value.customPrice?.trip === trip ? value.customPrice.price : null;
  const [resets, setResets] = useState(0);
  const [added, setAdded] = useState<Set<Added>>(new Set());
  const [optionsOpen, setOptionsOpen] = useState(false);
  // A row added in this opening only; an amount of 0 is gone the next time the sheet opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setAdded(new Set());
  }
  const wait = value.extras.wait;
  const setWait = (next: Partial<Wait>) => onChange({ ...value, extras: { ...value.extras, wait: { ...wait, ...next } } });
  const stops = value.extras.stops;
  const setStops = (next: Partial<Stops>) => onChange({ ...value, extras: { ...value.extras, stops: { ...stops, ...next } } });
  const setTolls = (tolls: string) => onChange({ ...value, extras: { ...value.extras, tolls } });
  const setAddons = (addons: Addon[]) => onChange({ ...value, extras: { ...value.extras, addons } });
  const setPrice = (price: number) =>
    onChange({ ...value, customPrice: price > 0 && price !== listPrice ? { trip, price } : null });
  const waitAmount = parseFloat(wait.amount);
  const stopAmount = parseFloat(stops.amount);
  const tollAmount = parseFloat(value.extras.tolls);
  // Closing the sheet drops custom charges with no amount, so a row set to 0 is gone on reopen.
  const handleClose = () => {
    const kept = value.extras.addons.filter(addon => parseFloat(addon.amount) > 0);
    if (kept.length !== value.extras.addons.length) onChange({ ...value, extras: { ...value.extras, addons: kept } });
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title="Adjust price"
      trailing={<button type="button" onClick={handleClose} className="min-h-tap font-semibold text-tint">Done</button>}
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
            {custom != null ? <> · <button type="button" className="relative text-tint after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-['']" onClick={() => { onChange({ ...value, customPrice: null }); setResets(count => count + 1); }}>Use it</button></> : null}
          </>
        ) : undefined}
      >
        <PriceField key={trip + ":" + resets} label={PRICE_LABEL[trip]} initial={custom ?? listPrice} onChange={setPrice} />
      </Section>

      <Section>
        <Row label="Extra charges" tint onClick={() => setOptionsOpen(true)} />
        {tollAmount > 0 || added.has("toll") ? (
          <MoneyField label="Tolls" placeholder="None" value={value.extras.tolls} onChange={setTolls} />
        ) : null}
        {waitAmount > 0 || added.has("waiting") ? (
          <>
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
          </>
        ) : null}
        {stopAmount > 0 || added.has("stops") ? (
          <>
            <MoneyField label="Price per stop" placeholder="None" value={stops.amount} onChange={amount => setStops({ amount })} />
            <Stepper label="Stops" value={stops.count} display={stops.count + (stops.count === 1 ? " stop" : " stops")} min={1} max={20} step={1} onChange={count => setStops({ count })} />
          </>
        ) : null}
        {value.extras.addons.map((addon, index) => (
          <div key={index} className="flex min-h-tap items-center gap-2 py-2 pl-4 pr-1">
            <WrapInput
              aria-label={"Charge " + (index + 1) + " name"}
              placeholder="Name"
              value={addon.name}
              onChange={name => setAddons(value.extras.addons.map((item, i) => (i === index ? { ...item, name } : item)))}
              className="min-w-0 flex-1"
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
            <button
              type="button"
              aria-label={"Remove charge " + (index + 1)}
              onClick={() => setAddons(value.extras.addons.filter((_, i) => i !== index))}
              className="grid size-tap place-items-center text-label-3"
            >
              <Close className="size-4" />
            </button>
          </div>
        ))}
      </Section>

      {hasBreakdown ? (
        <Section>
          <SwitchRow label="Show the breakdown on links" checked={value.shareBreakdown} onChange={shareBreakdown => onChange({ ...value, shareBreakdown })} />
        </Section>
      ) : null}

      {/* The options to add, as a bottom drawer. The rows live in the sheet, not here. */}
      <Sheet open={optionsOpen} onClose={() => setOptionsOpen(false)} title="Extra charges">
        <Section>
          <Row label="Toll" subtitle="One total for the trip" onClick={() => { setAdded(add => new Set(add).add("toll")); setOptionsOpen(false); }} />
          <Row label="Waiting" subtitle="Rate per hour and hours" onClick={() => { setAdded(add => new Set(add).add("waiting")); setOptionsOpen(false); }} />
          <Row label="Stops" subtitle="Price per stop and count" onClick={() => { setAdded(add => new Set(add).add("stops")); setOptionsOpen(false); }} />
          <Row label="Custom" subtitle="Name and amount" onClick={() => { setAddons([...value.extras.addons, { name: "", amount: "" }]); setOptionsOpen(false); }} />
        </Section>
      </Sheet>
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
