import { useId, useState } from "react";
import { Close, Row, Section, Sheet, SwitchRow } from "../../ui";
import type { Catalog } from "../fares";
import type { CalcSettings } from "../ledger";

function TextAdd({ label, placeholder, onAdd, options }: { label: string; placeholder: string; onAdd: (value: string) => void; options?: string[] }) {
  const [value, setValue] = useState("");
  const id = useId();
  const list = useId();
  const add = () => {
    const name = value.trim();
    if (!name) return;
    onAdd(name);
    setValue("");
  };
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <label htmlFor={id} className="sr-only">{label}</label>
      <input id={id} list={options ? list : undefined} value={value} onChange={event => setValue(event.target.value)} placeholder={placeholder}
        enterKeyHint="done" onKeyDown={event => { if (event.key === "Enter") add(); }} className="flex-1 bg-transparent outline-none placeholder:text-label-3" />
      {options ? <datalist id={list}>{options.map(option => <option key={option} value={option} />)}</datalist> : null}
      <button type="button" onClick={add} className="font-semibold text-tint">Add</button>
    </div>
  );
}

function RemoveRow({ label, detail, onRemove }: { label: string; detail?: string; onRemove: () => void }) {
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {detail ? <span className="truncate text-label-2">{detail}</span> : null}
      <button type="button" aria-label={"Remove " + label} onClick={onRemove} className="grid size-8 place-items-center rounded-full text-label-2">
        <Close className="size-4" />
      </button>
    </div>
  );
}

/** Where you work from: a trip that ends in one of these has no empty drive back on your rate. */
export function ZonesSheet({ open, onClose, settings, catalog, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; catalog: Catalog | undefined; onSave: (patch: Partial<CalcSettings>) => void;
}) {
  const zones = settings.operatingZones ?? [];
  const sheet = settings.allFareSheetZones ?? !Array.isArray(settings.operatingZones);
  return (
    <Sheet open={open} onClose={onClose} title="Where you work">
      <Section footer="A trip that ends in one of these needs no empty drive back on your rate.">
        <SwitchRow label="Every fare-sheet place" checked={sheet} onChange={value => onSave({ allFareSheetZones: value, operatingZones: zones })} />
      </Section>
      <Section header="Also">
        {zones.map(zone => <RemoveRow key={zone} label={zone} onRemove={() => onSave({ operatingZones: zones.filter(z => z !== zone), allFareSheetZones: sheet })} />)}
        <TextAdd label="Add a place" placeholder="Add a place" options={catalog?.places}
          onAdd={name => { if (!zones.includes(name)) onSave({ operatingZones: [...zones, name], allFareSheetZones: sheet }); }} />
      </Section>
    </Sheet>
  );
}

/** Your own names for places, like "Boro" for Borough Park. */
export function AliasesSheet({ open, onClose, settings, catalog, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; catalog: Catalog | undefined; onSave: (aliasEdits: Record<string, string | null>) => void;
}) {
  const aliases = Object.entries(settings.aliases ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const nameId = useId();
  const placeId = useId();
  const list = useId();
  const add = () => {
    if (!name.trim() || !place.trim()) return;
    onSave({ [name.trim()]: catalog?.resolvePlace(place.trim()) ?? place.trim() });
    setName("");
    setPlace("");
  };
  return (
    <Sheet open={open} onClose={onClose} title="Your names for places">
      <Section footer="Search finds the place by your name for it.">
        {aliases.length ? aliases.map(([alias, target]) => <RemoveRow key={alias} label={alias} detail={target} onRemove={() => onSave({ [alias]: null })} />)
          : <Row label="None yet" />}
      </Section>
      <Section header="Add">
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={nameId} className="flex-1">Your name</label>
          <input id={nameId} value={name} onChange={event => setName(event.target.value)} placeholder="Boro" className="w-40 bg-transparent text-right outline-none placeholder:text-label-3" />
        </div>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={placeId} className="flex-1">Place</label>
          <input id={placeId} list={list} value={place} onChange={event => setPlace(event.target.value)} placeholder="Borough Park" className="w-40 bg-transparent text-right outline-none placeholder:text-label-3" />
          <datalist id={list}>{catalog?.places.map(option => <option key={option} value={option} />)}</datalist>
        </div>
        <Row label="Add name" tint onClick={add} />
      </Section>
    </Sheet>
  );
}
