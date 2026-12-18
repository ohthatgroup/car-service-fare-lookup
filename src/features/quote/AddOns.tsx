import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { Checkmark, Close, MoneyField, Row, Section, Segmented, Sheet, Stepper, SwitchRow, WrapInput } from "../../ui";
import { LATE_NIGHT_HOURS, lateNightPercent, MINIVAN, type Addon, type Extras, type Stops, type Wait } from "../pricing";
import type { Adjustments } from "./adjust";

type Open = "late" | "wait" | "stops" | "other" | null;

const set = <span className="text-tint">Set</span>;

/**
 * The quote's add-ons, all on the screen: a switch for one that's on or off (Return), and a row for one that
 * needs a value, which reads Set until it has one. The whole row opens it.
 */
export function AddOns({ adjust, onAdjust, round, minivan }: {
  adjust: Adjustments; onAdjust: (value: Adjustments) => void;
  /** The Return switch, where the trip can be a round trip. */
  round?: { checked: boolean; onChange: (checked: boolean) => void };
  /** The larger vehicle's switch, with what it adds to this quote, where the route's base prices one. */
  minivan?: { amount: number; checked: boolean; onChange: (checked: boolean) => void };
}) {
  const [open, setOpen] = useState<Open>(null);
  const extras = adjust.extras;
  const setExtras = (next: Partial<Extras>) => onAdjust({ ...adjust, extras: { ...extras, ...next } });
  const late = LATE_NIGHT_HOURS.find(entry => entry.hour === extras.lateNight);
  const wait = parseFloat(extras.wait.amount) > 0
    ? extras.wait.unit === "hour" ? money(parseFloat(extras.wait.amount)) + "/hr × " + extras.wait.hours : money(parseFloat(extras.wait.amount))
    : null;
  const stopAmount = parseFloat(extras.stops.amount);
  const stops = stopAmount > 0 ? extras.stops.count + " × " + money(stopAmount) : null;
  const charges = extras.addons.filter(addon => parseFloat(addon.amount) > 0);
  const other = charges.length ? money(charges.reduce((sum, addon) => sum + parseFloat(addon.amount), 0)) : null;
  return (
    <>
      <Section header="Add-ons">
        {round ? <SwitchRow label="Return" checked={round.checked} onChange={round.onChange} /> : null}
        {minivan ? <SwitchRow label={MINIVAN} detail={"+" + money(minivan.amount)} checked={minivan.checked} onChange={minivan.onChange} /> : null}
        <Row label="Late night" detail={late ? late.label + " · +" + late.percent + "%" : set} onClick={() => setOpen("late")} />
        <Row label="Waiting" detail={wait ?? set} onClick={() => setOpen("wait")} />
        <Row label="Extra stops" detail={stops ?? set} onClick={() => setOpen("stops")} />
        <Row label="Other charge" detail={other ?? <span className="text-tint">Add</span>} onClick={() => setOpen("other")} />
      </Section>
      <LateNightSheet open={open === "late"} onClose={() => setOpen(null)} hour={extras.lateNight} onPick={lateNight => { setExtras({ lateNight }); setOpen(null); }} />
      <WaitSheet open={open === "wait"} onClose={() => setOpen(null)} wait={extras.wait} onChange={next => setExtras({ wait: { ...extras.wait, ...next } })} />
      <StopsSheet open={open === "stops"} onClose={() => setOpen(null)} stops={extras.stops} onChange={next => setExtras({ stops: { ...extras.stops, ...next } })} />
      <ChargesSheet key={open === "other" ? "open" : "closed"} open={open === "other"} addons={extras.addons}
        onClose={kept => { setExtras({ addons: kept }); setOpen(null); }} />
    </>
  );
}

function Done({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="min-h-tap px-2 font-semibold text-tint">Done</button>;
}

function LateNightSheet({ open, onClose, hour, onPick }: { open: boolean; onClose: () => void; hour: number | null; onPick: (hour: number | null) => void }) {
  const choice = (label: ReactNode, value: number | null) => (
    <Row key={String(value)} label={label} chevron={false} onClick={() => onPick(value)}
      detail={hour === value ? <Checkmark className="size-4 text-tint" /> : undefined} />
  );
  return (
    <Sheet open={open} onClose={onClose} title="Late night">
      <Section header="Pickup">
        {choice("None", null)}
        {LATE_NIGHT_HOURS.map(entry => choice(entry.label + " · +" + lateNightPercent(entry.hour) + "%", entry.hour))}
      </Section>
    </Sheet>
  );
}

function WaitSheet({ open, onClose, wait, onChange }: { open: boolean; onClose: () => void; wait: Wait; onChange: (next: Partial<Wait>) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Waiting" trailing={<Done onClick={onClose} />}>
      <Section>
        <Segmented label="How waiting is charged" value={wait.unit}
          options={[{ value: "hour", label: "Per hour" }, { value: "once", label: "Flat" }]} onChange={unit => onChange({ unit })} />
        <MoneyField label={wait.unit === "hour" ? "Rate per hour" : "Amount"} placeholder="None" value={wait.amount} onChange={amount => onChange({ amount })} />
        {wait.unit === "hour" ? (
          <Stepper label="Hours" value={wait.hours} display={wait.hours + (wait.hours === 1 ? " hr" : " hrs")} min={1} max={24} step={0.5} onChange={hours => onChange({ hours })} />
        ) : null}
      </Section>
      {parseFloat(wait.amount) > 0 ? (
        <Section><Row label="Remove waiting" danger onClick={() => { onChange({ amount: "" }); onClose(); }} /></Section>
      ) : null}
    </Sheet>
  );
}

function StopsSheet({ open, onClose, stops, onChange }: { open: boolean; onClose: () => void; stops: Stops; onChange: (next: Partial<Stops>) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Extra stops" trailing={<Done onClick={onClose} />}>
      <Section>
        <MoneyField label="Price per stop" placeholder="None" value={stops.amount} onChange={amount => onChange({ amount })} />
        <Stepper label="Stops" value={stops.count} display={stops.count + (stops.count === 1 ? " stop" : " stops")} min={1} max={20} step={1} onChange={count => onChange({ count })} />
      </Section>
      {parseFloat(stops.amount) > 0 ? (
        <Section><Row label="Remove stops" danger onClick={() => { onChange({ amount: "" }); onClose(); }} /></Section>
      ) : null}
    </Sheet>
  );
}

/** Named charges. Opens with an empty one to fill in; charges with no amount are dropped on Done. */
function ChargesSheet({ open, addons, onClose }: { open: boolean; addons: Addon[]; onClose: (kept: Addon[]) => void }) {
  const [rows, setRows] = useState<Addon[]>(() => (addons.length ? addons : [{ name: "", amount: "" }]));
  const finish = () => onClose(rows.filter(addon => parseFloat(addon.amount) > 0).map(addon => ({ ...addon, name: addon.name.trim() || "Charge" })));
  const edit = (index: number, next: Partial<Addon>) => setRows(rows.map((row, i) => (i === index ? { ...row, ...next } : row)));
  return (
    <Sheet open={open} onClose={finish} title="Other charges" trailing={<Done onClick={finish} />}>
      <Section>
        {rows.map((addon, index) => (
          <div key={index} className="flex min-h-tap items-center gap-2 py-2 pl-4 pr-1">
            <WrapInput aria-label={"Charge " + (index + 1) + " name"} placeholder="Name" value={addon.name}
              onChange={name => edit(index, { name })} className="min-w-0 flex-1" />
            <span className="text-label-2" aria-hidden="true">$</span>
            <input aria-label={"Charge " + (index + 1) + " amount"} inputMode="decimal" placeholder="0" value={addon.amount}
              onChange={event => edit(index, { amount: event.target.value.replace(/[^\d.]/g, "") })}
              className="w-20 bg-transparent text-right tabular-nums outline-none placeholder:text-label-3" />
            <button type="button" aria-label={"Remove charge " + (index + 1)} onClick={() => setRows(rows.filter((_, i) => i !== index))}
              className="grid size-tap place-items-center text-label-3">
              <Close className="size-4" />
            </button>
          </div>
        ))}
        <Row label="Add charge" tint onClick={() => setRows([...rows, { name: "", amount: "" }])} />
      </Section>
    </Sheet>
  );
}
