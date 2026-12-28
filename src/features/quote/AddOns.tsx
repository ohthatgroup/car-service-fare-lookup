import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { Checkmark, Close, MoneyField, Row, Section, Segmented, Sheet, Stepper, SwitchRow, WrapInput } from "../../ui";
import { fetchDrive } from "../fares";
import { ownPlaceAt, startPlace, streetKey, useLedger } from "../ledger";
import { lateNightHours, usePricing, type Addon, type Extras, type Stops, type Wait } from "../pricing";
import { DRIVE_BACK, DRIVE_OUT, type Adjustments, type Base, type Bases } from "./adjust";

const isDriveCharge = (addon: Addon) => addon.name === DRIVE_OUT || addon.name === DRIVE_BACK;

type Open = "late" | "wait" | "stops" | "other" | null;

const set = <span className="text-tint">Set</span>;

/**
 * The quote's add-ons, all on the screen: a switch for one that's on or off (Return), and a row for one that
 * needs a value, which reads Set until it has one. The whole row opens it.
 */
export function AddOns({ adjust, onAdjust, round, route }: {
  adjust: Adjustments; onAdjust: (value: Adjustments) => void;
  /** The Return switch, where the trip can be a round trip. */
  round?: { checked: boolean; onChange: (checked: boolean) => void };
  /** The quote's pickup and drop-off, for the drive out and back from the driver's base. */
  route?: { from: string; to: string };
}) {
  const [open, setOpenSheet] = useState<Open>(null);
  const extras = adjust.extras;
  const setExtras = (next: Partial<Extras>) => onAdjust({ ...adjust, extras: { ...extras, ...next } });
  const pricing = usePricing();
  // Waiting and stops open with the default price from Settings > Pricing, ready to adjust.
  const setOpen = (next: Open) => {
    if (next === "wait" && !extras.wait.amount && pricing.waitPerHour) setExtras({ wait: { ...extras.wait, unit: "hour", amount: String(pricing.waitPerHour) } });
    if (next === "stops" && !extras.stops.amount && pricing.stopPrice) setExtras({ stops: { ...extras.stops, amount: String(pricing.stopPrice) } });
    setOpenSheet(next);
  };
  const late = lateNightHours(pricing).find(entry => entry.hour === extras.lateNight);
  const wait = parseFloat(extras.wait.amount) > 0
    ? extras.wait.unit === "hour" ? money(parseFloat(extras.wait.amount)) + "/hr × " + extras.wait.hours : money(parseFloat(extras.wait.amount))
    : null;
  const stopAmount = parseFloat(extras.stops.amount);
  const stops = stopAmount > 0 ? extras.stops.count + " × " + money(stopAmount) : null;
  const charges = extras.addons.filter(addon => parseFloat(addon.amount) > 0 && !isDriveCharge(addon));
  const other = charges.length ? money(charges.reduce((sum, addon) => sum + parseFloat(addon.amount), 0)) : null;
  return (
    <>
      <Section header="Add-ons">
        {round ? <SwitchRow label="Return" checked={round.checked} onChange={checked => {
          // Return moves where the trip ends, so a drive back charged from the other stop goes off.
          if (extras.addons.some(addon => addon.name === DRIVE_BACK)) setExtras({ addons: extras.addons.filter(addon => addon.name !== DRIVE_BACK) });
          round.onChange(checked);
        }} /> : null}
        <Row label="Late night" detail={late ? late.label + " · +" + late.percent + "%" : set} onClick={() => setOpen("late")} />
        <Row label="Waiting" detail={wait ?? set} onClick={() => setOpen("wait")} />
        <Row label="Extra stops" detail={stops ?? set} onClick={() => setOpen("stops")} />
        <Row label="Other charge" detail={other ?? <span className="text-tint">Add</span>} onClick={() => setOpen("other")} />
        {route ? <DriveCharges route={{ from: route.from, to: round?.checked ? route.from : route.to }} bases={adjust.bases} extras={extras} onChange={addons => setExtras({ addons })} /> : null}
      </Section>
      <LateNightSheet open={open === "late"} onClose={() => setOpen(null)} hour={extras.lateNight} onPick={lateNight => { setExtras({ lateNight }); setOpen(null); }} />
      <WaitSheet open={open === "wait"} onClose={() => setOpen(null)} wait={extras.wait} onChange={next => setExtras({ wait: { ...extras.wait, ...next } })} />
      <StopsSheet open={open === "stops"} onClose={() => setOpen(null)} stops={extras.stops} onChange={next => setExtras({ stops: { ...extras.stops, ...next } })} />
      <ChargesSheet key={open === "other" ? "open" : "closed"} open={open === "other"} addons={extras.addons.filter(addon => !isDriveCharge(addon))}
        onClose={kept => { setExtras({ addons: [...kept, ...extras.addons.filter(isDriveCharge)] }); setOpen(null); }} />
    </>
  );
}

function Done({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="min-h-tap px-2 font-semibold text-tint">Done</button>;
}

function LateNightSheet({ open, onClose, hour, onPick }: { open: boolean; onClose: () => void; hour: number | null; onPick: (hour: number | null) => void }) {
  const pricing = usePricing();
  const choice = (label: ReactNode, value: number | null) => (
    <Row key={String(value)} label={label} chevron={false} onClick={() => onPick(value)}
      detail={hour === value ? <Checkmark className="size-4 text-tint" /> : undefined} />
  );
  return (
    <Sheet open={open} onClose={onClose} title="Late night">
      <Section header="Pickup">
        {choice("None", null)}
        {lateNightHours(pricing).filter(entry => entry.percent > 0).map(entry => choice(entry.label + " · +" + entry.percent + "%", entry.hour))}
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

/**
 * Charge drive out and Charge drive back: offered when the pickup or the drop-off is away from the driver's own
 * places and Pricing has a rate a mile. Switching one on asks Google for that drive once (kept after), and the
 * row says the charge or that the drive wasn't found. `route.to` is where the trip ends: the pickup again on a return.
 */
function DriveCharges({ route, bases, extras, onChange }: { route: { from: string; to: string }; bases?: Bases; extras: Extras; onChange: (addons: Addon[]) => void }) {
  const places = useLedger().data?.settings.ownPlaces;
  // The bases set on the Map, else the place rides start from.
  const usual = startPlace(places)?.address;
  const out = bases?.start?.address ?? usual;
  const back = bases?.end?.address ?? usual;
  const perMile = usePricing().drivePerMile;
  const [state, setState] = useState<Record<string, "busy" | "failed" | "notFound" | undefined>>({});
  if (!perMile || (!out && !back)) return null;
  // A base set on the Map is away from any stop but itself; without one, the driver's own places have no drive to charge.
  const away = (base: Base | undefined, stop: string) => (base ? streetKey(base.address) !== streetKey(stop) : !!usual && !ownPlaceAt(places, stop));
  const legs = [
    { name: DRIVE_OUT, label: "Charge drive out", show: away(bases?.start, route.from), ends: [out ?? "", route.from] as const },
    { name: DRIVE_BACK, label: "Charge drive back", show: away(bases?.end, route.to), ends: [route.to, back ?? ""] as const },
  ].filter(leg => leg.show && route.from && route.to);
  const turn = (name: string, ends: readonly [string, string], on: boolean) => {
    const rest = extras.addons.filter(addon => addon.name !== name);
    if (!on) { setState(current => ({ ...current, [name]: undefined })); onChange(rest); return; }
    setState(current => ({ ...current, [name]: "busy" }));
    fetchDrive(ends[0], ends[1], true).then(found => {
      if (found.kind !== "drive") return setState(current => ({ ...current, [name]: "notFound" }));
      setState(current => ({ ...current, [name]: undefined }));
      onChange([...rest, { name, amount: (Math.round(found.drive.miles * perMile * 100) / 100).toFixed(2) }]);
    }, () => setState(current => ({ ...current, [name]: "failed" })));
  };
  return (
    <>
      {legs.map(leg => {
        const charge = extras.addons.find(addon => addon.name === leg.name);
        const status = state[leg.name];
        const detail = status === "busy" ? "Checking…"
          : status ? <span className="text-red">{status === "notFound" ? "Not found" : "Didn’t work"}</span>
          : charge ? <span className="text-green">{money(parseFloat(charge.amount))}</span> : undefined;
        return <SwitchRow key={leg.name} label={leg.label} detail={detail} checked={!!charge || status === "busy"} onChange={on => turn(leg.name, leg.ends, on)} />;
      })}
    </>
  );
}

/** Named charges. Opens with an empty one to fill in; charges with no amount are dropped on Done. */
function ChargesSheet({ open, addons, onClose }: { open: boolean; addons: Addon[]; onClose: (kept: Addon[]) => void }) {
  const presets = usePricing().presets;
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
      {presets.length ? (
        <Section header="Presets">
          {presets.map(preset => (
            <Row key={preset.name} label={preset.name} detail={money(preset.amount)} chevron={false}
              onClick={() => setRows([...rows.filter(row => row.name.trim() || row.amount), { name: preset.name, amount: String(preset.amount) }])} />
          ))}
        </Section>
      ) : null}
    </Sheet>
  );
}
