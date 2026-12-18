import { useId, useState } from "react";
import { Close, Row, SearchField, Section, Sheet, SwitchRow, WrapInput } from "../../ui";
import { addAlias, placeAliases, removeAlias, renameAlias, searchPlaces, useKeptPlaces, type AliasPatch, type Catalog, type KeptPlace } from "../fares";
import { startPlace, type CalcSettings, type OwnPlace } from "../ledger";
import { forgetPickedAddress, readPickedAddresses, StopPicker } from "../quote";

function RemoveRow({ label, detail, onRemove }: { label: string; detail?: string; onRemove: () => void }) {
  return (
    <div className="flex min-h-tap items-center gap-3 py-2 pr-2 pl-4">
      <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
      {detail ? <span className="max-w-[45%] text-right text-label-2 wrap-anywhere">{detail}</span> : null}
      <button type="button" aria-label={"Remove " + label} onClick={onRemove} className="grid size-8 place-items-center rounded-full text-label-2">
        <Close className="size-4" />
      </button>
    </div>
  );
}

/** Where an address belongs: the area whose name, or one of whose aliases, it holds. */
function areaOf(address: string, areas: readonly { place: string; names: string[] }[]): string | null {
  const text = address.toLowerCase();
  return areas.find(area => area.names.some(name => name.length > 2 && text.includes(name.toLowerCase())))?.place ?? null;
}

type Address = { label: string; kept: KeptPlace | null; phone: boolean };

/**
 * Places: the driver's own places first (never a ride; rides and runs start and end at the marked one), then each
 * area with its aliases and the addresses in it, any of which can be changed or removed when it leads search astray.
 */
export function PlacesSheet({ open, onClose, settings, catalog, onSave }: {
  open: boolean; onClose: () => void; settings: CalcSettings; catalog: Catalog | undefined;
  onSave: (patch: AliasPatch | Partial<CalcSettings>) => Promise<unknown>;
}) {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<string | null>(null);
  const [own, setOwn] = useState<OwnPlace | "new" | null>(null);
  const [editing, setEditing] = useState<{ from: string | null } | null>(null);
  const [picked, setPicked] = useState(readPickedAddresses);
  const kept = useKeptPlaces();
  const [problem, setProblem] = useState<string | null>(null);
  const ownPlaces = settings.ownPlaces ?? [];
  const places = catalog ? [...catalog.places].sort((a, b) => a.localeCompare(b)) : [];
  const shown = catalog && query.trim() ? searchPlaces(catalog, query.trim(), undefined, settings).map(hit => hit.place) : places;
  const areas = catalog ? places.map(place => ({ place, names: [place, ...placeAliases(catalog, place, settings).map(alias => alias.name)] })) : [];
  // Every address the app knows: picked on this phone, and (for the owner) kept with Google's id.
  const addresses = new Map<string, Address>();
  for (const label of picked) addresses.set(label.toLowerCase(), { label, kept: null, phone: true });
  for (const row of kept.places.filter(row => row.kind === "picked")) {
    const current = addresses.get(row.label.toLowerCase());
    addresses.set(row.label.toLowerCase(), { label: row.label, kept: row, phone: current?.phone ?? false });
  }
  const inArea = (name: string | null) => [...addresses.values()].filter(address => areaOf(address.label, areas) === name);
  const pin = (name: string) => kept.places.find(row => row.kind === "sheet" && row.key === name.trim().replace(/\s+/g, " ").toLowerCase());
  const save = (patch: AliasPatch | null) => { if (patch) void onSave(patch); };
  const forget = (address: Address) => {
    setProblem(null);
    if (address.phone) setPicked(forgetPickedAddress(address.label));
    if (address.kept) kept.forget(address.kept.key).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t remove it."));
  };
  const saveOwn = (next: OwnPlace[]) => onSave({ ownPlaces: next });
  const others = inArea(null);
  return (
    <>
      <Sheet open={open} onClose={onClose} title="Places" closeLabel="Close">
        <Section header="My places">
          {ownPlaces.map(place => <Row key={place.id} label={place.name} subtitle={place.address} detail={startPlace(ownPlaces)?.id === place.id ? "Start" : undefined} onClick={() => setOwn(place)} />)}
          <Row label="Add a place" tint onClick={() => setOwn("new")} />
        </Section>
        <SearchField label="Search areas" placeholder="Search" value={query} onChange={setQuery} />
        <Section header="Areas">
          {shown.length ? shown.map(name => <Row key={name} label={name} detail={(catalog ? placeAliases(catalog, name, settings).length : 0) + inArea(name).length || undefined} onClick={() => setArea(name)} />)
            : <Row label="No areas" />}
        </Section>
        {others.length && !query.trim() ? (
          <Section header="Other addresses" footer={problem ?? undefined}>
            {others.map(address => <RemoveRow key={address.label} label={address.label} onRemove={() => forget(address)} />)}
          </Section>
        ) : null}
      </Sheet>
      {catalog && area ? (
        <Sheet open onClose={() => setArea(null)} title={area} closeLabel="Back">
          {pin(area)?.address ? <Section><Row label="Map spot" detail={pin(area)?.address ?? undefined} /></Section> : null}
          <Section header="Aliases">
            {placeAliases(catalog, area, settings).map(alias => <Row key={alias.name} label={alias.name} onClick={() => setEditing({ from: alias.name })} />)}
            <Row label="Add alias" tint onClick={() => setEditing({ from: null })} />
          </Section>
          {inArea(area).length ? (
            <Section header="Addresses" footer={problem ?? undefined}>
              {inArea(area).map(address => <RemoveRow key={address.label} label={address.label} onRemove={() => forget(address)} />)}
            </Section>
          ) : null}
        </Sheet>
      ) : null}
      {catalog && area && editing ? (
        <AliasEditSheet key={editing.from ?? ""} from={editing.from} onClose={() => setEditing(null)}
          onDone={name => {
            save(editing.from == null ? addAlias(catalog, area, name, settings) : renameAlias(catalog, area, editing.from, name, settings));
            setEditing(null);
          }}
          onDelete={editing.from == null ? undefined : () => {
            save(removeAlias(catalog, area, editing.from ?? "", settings));
            setEditing(null);
          }} />
      ) : null}
      {catalog && own ? (
        <OwnPlaceSheet key={own === "new" ? "new" : own.id} place={own === "new" ? null : own} catalog={catalog} onClose={() => setOwn(null)}
          onDone={place => {
            const rest = ownPlaces.filter(row => row.id !== place.id).map(row => (place.start ? { ...row, start: false } : row));
            const next = own === "new" ? [...rest, place] : ownPlaces.map(row => (row.id === place.id ? place : place.start ? { ...row, start: false } : row));
            return saveOwn(next).then(() => setOwn(null));
          }}
          onDelete={own === "new" ? undefined : () => saveOwn(ownPlaces.filter(row => row.id !== own.id)).then(() => setOwn(null))} />
      ) : null}
    </>
  );
}

/** One of the driver's own places: its name, its address picked like a stop, and whether rides and runs start there. */
function OwnPlaceSheet({ place, catalog, onClose, onDone, onDelete }: {
  place: OwnPlace | null; catalog: Catalog; onClose: () => void; onDone: (place: OwnPlace) => Promise<void>; onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(place?.name ?? "");
  const [address, setAddress] = useState(place?.address ?? "");
  const [start, setStart] = useState(place?.start ?? false);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const fail = (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save.");
  const done = () => {
    if (!name.trim()) return setProblem("Enter a name.");
    if (!address.trim()) return setProblem("Pick the address.");
    onDone({ id: place?.id ?? crypto.randomUUID(), name: name.trim().slice(0, 40), address: address.trim(), start }).catch(fail);
  };
  return (
    <>
      <Sheet open onClose={onClose} title={place ? place.name : "New place"}
        trailing={<button type="button" onClick={done} className="min-h-tap px-2 font-semibold text-tint">Done</button>}>
        <Section footer={problem ?? undefined}>
          <div className="flex min-h-tap items-center gap-3 px-4 py-2">
            <label htmlFor={id} className="sr-only">Name</label>
            <WrapInput id={id} value={name} onChange={setName} placeholder="Name" autoComplete="off" maxLength={40} className="min-w-0 flex-1" />
          </div>
          <Row label="Address" detail={address || "Pick"} onClick={() => setPicking(true)} />
          <SwitchRow label="Start and end here" checked={start} onChange={setStart} />
        </Section>
        {onDelete ? <Section><Row label="Delete place" danger onClick={() => void onDelete().catch(fail)} /></Section> : null}
      </Sheet>
      <StopPicker which="pickup" open={picking} onClose={() => setPicking(false)} catalog={catalog} other={undefined} onPick={label => { setAddress(label); setPicking(false); }} />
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
        <div className="flex min-h-tap items-center gap-3 px-4 py-2">
          <label htmlFor={id} className="sr-only">Alias</label>
          <WrapInput id={id} value={name} onChange={setName} placeholder="Alias" autoComplete="off" onDone={done} className="min-w-0 flex-1" />
        </div>
      </Section>
      {onDelete ? <Section><Row label="Delete alias" danger onClick={onDelete} /></Section> : null}
    </Sheet>
  );
}
