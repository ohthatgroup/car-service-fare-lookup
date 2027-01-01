import { createContext, useContext, useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { cleanMoney, cleanNumber, Close, MoneyField, NumberField, Row, Section, Segmented, Sheet, SwitchRow, WrapInput } from "../../ui";
import { useCatalog, useSavePricing } from "../fares";
import { AREA_LABEL, AREAS, lateNightHours, MINIVAN, pricingNow, usePricing, type AreaKey, type PricingConfig } from "../pricing";

type Open = AreaKey | "formula" | "rounding" | "late" | "minivan" | "quote" | "presets" | null;

const text = (value: number | null | undefined) => (value == null ? "" : String(value));
const read = (value: string) => (value.trim() === "" ? null : parseFloat(value));
const positive = (value: string, fallback: number) => {
  const number = read(value);
  return number != null && number > 0 ? number : fallback;
};

function Done({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} className="min-h-tap px-2 font-semibold text-tint">Done</button>;
}

/** Why the last save failed, shown in the sheet that was saving, since the Pricing sheet sits behind it. */
const Problem = createContext<string | null>(null);

function EditSheet({ title, onClose, onDone, children }: { title: string; onClose: () => void; onDone: () => void; children: ReactNode }) {
  const problem = useContext(Problem);
  return (
    <Sheet open onClose={onClose} title={title} trailing={<Done onClick={onDone} />}
      headerExtra={problem ? <p role="alert" className="px-2 pb-1 text-center text-footnote text-red">{problem}</p> : undefined}>
      {children}
    </Sheet>
  );
}

/**
 * Pricing: the mini van switch and line for every driver; for the owner, the formula, late night, mini van amounts,
 * quote defaults and preset charges every quote prices with.
 */
export function PricingSheet({ open, onClose, owner, minivanDefault, minivanLabel, onMinivanDefault, onMinivanLabel, children }: {
  open: boolean; onClose: () => void; owner: boolean; minivanDefault: boolean; minivanLabel: string | undefined;
  onMinivanDefault: (value: boolean) => void; onMinivanLabel: () => void; children?: ReactNode;
}) {
  const catalog = useCatalog();
  const savePricing = useSavePricing();
  const [sheet, setOpenSheet] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const setSheet = (next: Open) => { setProblem(null); setOpenSheet(next); };
  const pricing = usePricing();
  const night = lateNightHours(pricing).map(entry => entry.percent).filter(percent => percent > 0);
  const save = (patch: Partial<PricingConfig>) => {
    setProblem(null);
    return savePricing({ ...pricingNow(), ...patch }).then(() => setSheet(null), (error: unknown) => {
      setProblem(error instanceof Error ? error.message : "Couldn’t save.");
    });
  };
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Pricing" closeLabel="Back">
        {owner ? (
          <>
            <Section header="Borough Park" footer={problem ?? undefined}>
              {AREAS.map(area => (
                <Row key={area} label={<span className="whitespace-nowrap">{AREA_LABEL[area]}</span>} detail={<span className="text-subhead whitespace-nowrap">{money(pricing.areas[area].base) + " + " + money(pricing.areas[area].perMile) + "/mi"}</span>} onClick={() => setSheet(area)} />
              ))}
            </Section>
            <Section header="Every other town">
              <Row label="Rates" subtitle={<span className="text-footnote whitespace-nowrap">{money(pricing.cityPerMile) + "/mi + " + money(pricing.cityPerMinute) + "/min · " + money(pricing.outBase) + " + " + money(pricing.outPerMile) + "/mi"}</span>} onClick={() => setSheet("formula")} />
            </Section>
            <Section header="Every price">
              <Row label="Rounding and return" detail={money(pricing.roundTo) + ", " + pricing.roundTrip + "×"} onClick={() => setSheet("rounding")} />
              <Row label="Late night" detail={night.length ? "+" + Math.min(...night) + "–" + Math.max(...night) + "%" : "Off"} onClick={() => setSheet("late")} />
            </Section>
          </>
        ) : null}
        <Section header="Mini van">
          <SwitchRow label="On new quotes" checked={minivanDefault} onChange={onMinivanDefault} />
          <Row label="Mini van line" subtitle={minivanLabel?.trim() || MINIVAN} onClick={onMinivanLabel} />
          {owner ? <Row label="Amounts" detail={pricing.minivan ? pricing.minivan.length + " bands" : "Price sheet"} onClick={() => setSheet("minivan")} /> : null}
        </Section>
        {owner ? (
          <Section header="Quotes">
            <Row label="Defaults" subtitle={[
              pricing.waitPerHour ? "Waiting " + money(pricing.waitPerHour) + "/hr" : null,
              pricing.stopPrice ? "Stop " + money(pricing.stopPrice) : null,
              pricing.drivePerMile ? "Drive out and back " + money(pricing.drivePerMile) + "/mi" : null,
              pricing.tollPass === "ezpass" ? "E-ZPass" : "No toll pass",
            ].filter(Boolean).join(" · ")} onClick={() => setSheet("quote")} />
            <Row label="Preset charges" detail={pricing.presets.length || "None"} onClick={() => setSheet("presets")} />
          </Section>
        ) : null}
        {children}
      </Sheet>
      <Problem.Provider value={problem}>
      {sheet === "formula" ? <FormulaSheet pricing={pricing} onClose={() => setSheet(null)} onSave={save} /> : null}
      {AREAS.map(area => (sheet === area ? <AreaSheet key={area} area={area} pricing={pricing} onClose={() => setSheet(null)} onSave={save} /> : null))}
      {sheet === "rounding" ? <RoundingSheet pricing={pricing} onClose={() => setSheet(null)} onSave={save} /> : null}
      {sheet === "late" ? <LateNightSheet pricing={pricing} onClose={() => setSheet(null)} onSave={save} /> : null}
      {sheet === "minivan" ? <MinivanSheet bands={pricing.minivan ?? [...(catalog.data?.rulesByBase.values() ?? [])][0]?.minivan_brackets ?? []} onClose={() => setSheet(null)} onSave={save} /> : null}
      {sheet === "quote" ? <QuoteDefaultsSheet pricing={pricing} onClose={() => setSheet(null)} onSave={save} /> : null}
      {sheet === "presets" ? <PresetsSheet presets={pricing.presets} onClose={() => setSheet(null)} onSave={save} /> : null}
      </Problem.Provider>
    </>
  );
}

type EditProps = { pricing: PricingConfig; onClose: () => void; onSave: (patch: Partial<PricingConfig>) => Promise<void> };

function FormulaSheet({ pricing, onClose, onSave }: EditProps) {
  const [values, setValues] = useState({
    cityMiles: text(pricing.cityMiles), cityPerMile: text(pricing.cityPerMile), cityPerMinute: text(pricing.cityPerMinute),
    outBase: text(pricing.outBase), outPerMile: text(pricing.outPerMile),
  });
  const field = (key: keyof typeof values, clean = cleanNumber) => ({ value: values[key], onChange: (value: string) => setValues(current => ({ ...current, [key]: clean(value) })) });
  const done = () => {
    void onSave({
      cityMiles: positive(values.cityMiles, pricing.cityMiles), cityPerMile: read(values.cityPerMile) ?? pricing.cityPerMile,
      cityPerMinute: read(values.cityPerMinute) ?? pricing.cityPerMinute, outBase: read(values.outBase) ?? pricing.outBase,
      outPerMile: read(values.outPerMile) ?? pricing.outPerMile,
    });
  };
  return (
    <EditSheet onClose={onClose} title="Rates" onDone={done}>
      <Section header="City">
        <NumberField label="Up to" unit="mi" {...field("cityMiles")} />
        <MoneyField label="Per mile" {...field("cityPerMile", cleanMoney)} />
        <MoneyField label="Per minute" {...field("cityPerMinute", cleanMoney)} />
      </Section>
      <Section header="Out of town">
        <MoneyField label="Base" {...field("outBase", cleanMoney)} />
        <MoneyField label="Per mile" {...field("outPerMile", cleanMoney)} />
      </Section>
    </EditSheet>
  );
}

/** One area's rates for a Borough Park trip, tolls included. */
function AreaSheet({ area, pricing, onClose, onSave }: EditProps & { area: AreaKey }) {
  const rates = pricing.areas[area];
  const [base, setBase] = useState(text(rates.base));
  const [perMile, setPerMile] = useState(text(rates.perMile));
  const [less, setLess] = useState(text(rates.returnLess));
  const done = () => void onSave({
    areas: { ...pricing.areas, [area]: { base: read(base) ?? rates.base, perMile: read(perMile) ?? rates.perMile, returnLess: read(less) ?? 0 } },
  });
  return (
    <EditSheet onClose={onClose} title={AREA_LABEL[area]} onDone={done}>
      <Section>
        <MoneyField label="Base" value={base} onChange={value => setBase(cleanMoney(value))} />
        <MoneyField label="Per mile" value={perMile} onChange={value => setPerMile(cleanMoney(value))} />
        <MoneyField label="Return, less" value={less} onChange={value => setLess(cleanMoney(value))} />
      </Section>
    </EditSheet>
  );
}

function RoundingSheet({ pricing, onClose, onSave }: EditProps) {
  const [roundTo, setRoundTo] = useState(text(pricing.roundTo));
  const [roundTrip, setRoundTrip] = useState(text(pricing.roundTrip));
  const done = () => void onSave({ roundTo: positive(roundTo, pricing.roundTo), roundTrip: positive(roundTrip, pricing.roundTrip) });
  return (
    <EditSheet onClose={onClose} title="Rounding and return" onDone={done}>
      <Section>
        <MoneyField label="Round to" value={roundTo} onChange={value => setRoundTo(cleanMoney(value))} />
        <NumberField label="Round trip" unit="×" value={roundTrip} onChange={value => setRoundTrip(cleanNumber(value))} />
      </Section>
    </EditSheet>
  );
}

function LateNightSheet({ pricing, onClose, onSave }: EditProps) {
  const hours = lateNightHours(pricing);
  const [values, setValues] = useState(hours.map(entry => String(entry.percent)));
  const done = () => void onSave({ lateNight: values.map(value => Math.min(200, read(value) ?? 0)) });
  return (
    <EditSheet onClose={onClose} title="Late night" onDone={done}>
      <Section header="Pickup">
        {hours.map((entry, index) => (
          <NumberField key={entry.hour} label={entry.label} unit="%" value={values[index] ?? ""}
            onChange={value => setValues(current => current.map((old, i) => (i === index ? cleanNumber(value) : old)))} />
        ))}
      </Section>
    </EditSheet>
  );
}

type Band = [number, number, number];

function MinivanSheet({ bands, onClose, onSave }: { bands: readonly (readonly number[])[]; onClose: () => void; onSave: (patch: Partial<PricingConfig>) => Promise<void> }) {
  const [rows, setRows] = useState(() => bands.map(band => ({ upTo: text(band[0]), oneWay: text(band[1]), round: text(band[2] ?? band[1]) })));
  const edit = (index: number, key: "upTo" | "oneWay" | "round", value: string) =>
    setRows(current => current.map((row, i) => (i === index ? { ...row, [key]: cleanMoney(value) } : row)));
  const done = () => {
    const kept: Band[] = rows
      .map(row => [read(row.upTo), read(row.oneWay), read(row.round) ?? read(row.oneWay)] as const)
      .filter((band): band is readonly [number, number, number] => band.every(value => value != null && value >= 0) && (band[0] ?? 0) > 0)
      .map(band => [band[0], band[1], band[2]] as Band)
      .sort((a, b) => a[0] - b[0]);
    void onSave({ minivan: kept.length ? kept : null });
  };
  return (
    <EditSheet onClose={onClose} title="Mini van amounts" onDone={done}>
      {rows.map((row, index) => (
        <Section key={index} header={"Band " + (index + 1)}>
          <MoneyField label="Price up to" value={row.upTo} onChange={value => edit(index, "upTo", value)} />
          <MoneyField label="One way" value={row.oneWay} onChange={value => edit(index, "oneWay", value)} />
          <MoneyField label="Round trip" value={row.round} onChange={value => edit(index, "round", value)} />
          <Row label="Remove band" danger onClick={() => setRows(current => current.filter((_, i) => i !== index))} />
        </Section>
      ))}
      <Section><Row label="Add band" tint onClick={() => setRows(current => [...current, { upTo: "", oneWay: "", round: "" }])} /></Section>
    </EditSheet>
  );
}

function QuoteDefaultsSheet({ pricing, onClose, onSave }: EditProps) {
  const [wait, setWait] = useState(text(pricing.waitPerHour));
  const [stop, setStop] = useState(text(pricing.stopPrice));
  const [drive, setDrive] = useState(text(pricing.drivePerMile));
  const [toll, setToll] = useState(pricing.tollPass);
  const done = () => void onSave({ waitPerHour: read(wait), stopPrice: read(stop), drivePerMile: read(drive), tollPass: toll });
  return (
    <EditSheet onClose={onClose} title="Defaults" onDone={done}>
      <Section>
        <MoneyField label="Waiting per hour" placeholder="None" value={wait} onChange={value => setWait(cleanMoney(value))} />
        <MoneyField label="Extra stop" placeholder="None" value={stop} onChange={value => setStop(cleanMoney(value))} />
        <MoneyField label="Drive out and back per mile" placeholder="None" value={drive} onChange={value => setDrive(cleanMoney(value))} />
      </Section>
      <Section header="Toll pass">
        <Segmented label="Toll pass" value={toll} options={[{ value: "ezpass", label: "E-ZPass" }, { value: "none", label: "None" }]} onChange={setToll} />
      </Section>
    </EditSheet>
  );
}

function PresetsSheet({ presets, onClose, onSave }: { presets: PricingConfig["presets"]; onClose: () => void; onSave: (patch: Partial<PricingConfig>) => Promise<void> }) {
  const [rows, setRows] = useState(() => (presets.length ? presets : [{ name: "", amount: 0 }]).map(preset => ({ name: preset.name, amount: preset.amount ? String(preset.amount) : "" })));
  const edit = (index: number, next: Partial<{ name: string; amount: string }>) => setRows(current => current.map((row, i) => (i === index ? { ...row, ...next } : row)));
  const done = () => void onSave({
    presets: rows.map(row => ({ name: row.name.trim().slice(0, 40), amount: read(row.amount) ?? 0 })).filter(row => row.name && row.amount > 0).slice(0, 12),
  });
  return (
    <EditSheet onClose={onClose} title="Preset charges" onDone={done}>
      <Section>
        {rows.map((row, index) => (
          <div key={index} className="flex min-h-tap items-center gap-2 py-2 pl-4 pr-1">
            <WrapInput aria-label={"Preset " + (index + 1) + " name"} placeholder="Name" value={row.name} maxLength={40} onChange={name => edit(index, { name })} className="min-w-0 flex-1" />
            <span className="text-label-2" aria-hidden="true">$</span>
            <input aria-label={"Preset " + (index + 1) + " amount"} inputMode="decimal" placeholder="0" value={row.amount}
              onChange={event => edit(index, { amount: cleanMoney(event.target.value) })}
              className="w-20 bg-transparent text-right tabular-nums outline-none placeholder:text-label-3" />
            <button type="button" aria-label={"Remove preset " + (index + 1)} onClick={() => setRows(current => current.filter((_, i) => i !== index))}
              className="grid size-tap place-items-center text-label-3">
              <Close className="size-4" />
            </button>
          </div>
        ))}
        {rows.length < 12 ? <Row label="Add preset" tint onClick={() => setRows(current => [...current, { name: "", amount: "" }])} /> : null}
      </Section>
    </EditSheet>
  );
}
