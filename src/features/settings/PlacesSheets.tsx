import { useId, useState } from "react";
import { Close, Row, SearchField, Section, Sheet, SwitchRow } from "../../ui";
import { addAlias, placeAliases, removeAlias, renameAlias, type AliasPatch, type Catalog } from "../fares";
import { searchPlaces } from "../quote/search";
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
      <Section>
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

/** The names that find each place in search, built-in and the owner's own: a place to add, change or remove them. */
export function AliasesSheet({ open, onClose, settings, catalog, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; catalog: Catalog | undefined; onSave: (patch: AliasPatch) => void;
}) {
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ from: string | null } | null>(null);
  const places = catalog ? [...catalog.places].sort((a, b) => a.localeCompare(b)) : [];
  const shown = catalog && query.trim() ? searchPlaces(catalog, query.trim(), undefined, settings).map(hit => hit.place) : places;
  const count = (name: string) => (catalog ? placeAliases(catalog, name, settings).length : 0);
  const save = (patch: AliasPatch | null) => { if (patch) onSave(patch); };
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Place aliases" closeLabel="Close">
        <SearchField label="Search places" placeholder="Search" value={query} onChange={setQuery} />
        <Section>
          {shown.length ? shown.map(name => <Row key={name} label={name} detail={count(name) || undefined} onClick={() => setPlace(name)} />)
            : <Row label="No places" />}
        </Section>
      </Sheet>
      {catalog && place ? (
        <Sheet open onClose={() => setPlace(null)} title={place} closeLabel="Back">
          <Section>
            {placeAliases(catalog, place, settings).map(alias => <Row key={alias.name} label={alias.name} onClick={() => setEditing({ from: alias.name })} />)}
            <Row label="Add alias" tint onClick={() => setEditing({ from: null })} />
          </Section>
        </Sheet>
      ) : null}
      {catalog && place && editing ? (
        <AliasEditSheet key={editing.from ?? ""} from={editing.from} onClose={() => setEditing(null)}
          onDone={name => {
            save(editing.from == null ? addAlias(catalog, place, name, settings) : renameAlias(catalog, place, editing.from, name, settings));
            setEditing(null);
          }}
          onDelete={editing.from == null ? undefined : () => {
            save(removeAlias(catalog, place, editing.from ?? "", settings));
            setEditing(null);
          }} />
      ) : null}
    </>
  );
}

/** One alias: its name, Done to keep it, and Delete for one that's there already. */
function AliasEditSheet({ from, onClose, onDone, onDelete }: { from: string | null; onClose: () => void; onDone: (name: string) => void; onDelete?: () => void }) {
  const [name, setName] = useState(from ?? "");
  const id = useId();
  const done = () => { if (name.trim()) onDone(name.trim()); else onClose(); };
  return (
    <Sheet open onClose={onClose} title={from == null ? "New alias" : "Alias"}
      trailing={<button type="button" onClick={done} className="font-semibold text-tint">Done</button>}>
      <Section>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={id} className="sr-only">Alias</label>
          <input id={id} value={name} onChange={event => setName(event.target.value)} placeholder="Alias" autoComplete="off" enterKeyHint="done"
            onKeyDown={event => { if (event.key === "Enter") done(); }} className="flex-1 bg-transparent outline-none placeholder:text-label-3" />
        </div>
      </Section>
      {onDelete ? <Section><Row label="Delete alias" danger onClick={onDelete} /></Section> : null}
    </Sheet>
  );
}
