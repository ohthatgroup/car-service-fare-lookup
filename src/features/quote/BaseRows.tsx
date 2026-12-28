import { useState, type ReactNode } from "react";
import { AddMenuRow, Close, Row, Section } from "../../ui";
import type { Catalog, EmptyDrive } from "../fares";
import { useLedger } from "../ledger";
import type { Base } from "./adjust";
import type { BaseDrives, BaseEnd } from "./bases";
import { StopPicker } from "./StopPicker";

export const BASE_LABEL: Record<BaseEnd, string> = { start: "Start base", end: "End base" };

/** What a base's drive reads until it's in: a press asks Google, then the answer. Nothing once it's there. */
export function driveStatus(state: EmptyDrive["state"]): ReactNode {
  return state === "ready" ? null
    : state === "ask" ? <span className="text-tint">Get drive</span>
    : state === "busy" ? "Checking…"
    : <span className="text-red">{state === "notFound" ? "Not found" : "Didn’t work · Try again"}</span>;
}

/** Start base and End base under the map: a link adds one, from the driver's own places or any address, and an X takes it off. */
export function BaseRows({ catalog, drives, onBase }: { catalog: Catalog; drives: BaseDrives; onBase: (end: BaseEnd, base: Base | null) => void }) {
  const places = useLedger().data?.settings.ownPlaces ?? [];
  const [picking, setPicking] = useState<BaseEnd | null>(null);
  const pick = (end: BaseEnd, base: Base) => {
    onBase(end, base);
    drives[end].ask(base);
  };
  const row = (end: BaseEnd) => {
    const { base, state, ask } = drives[end];
    const label = BASE_LABEL[end];
    if (!base) {
      const other = { label: "Other address", onSelect: () => setPicking(end) };
      const add = "Add " + label.toLowerCase();
      return places.length
        ? <AddMenuRow key={end} label={add} options={[...places.map(place => ({ label: place.name, onSelect: () => pick(end, { name: place.name, address: place.address }) })), other]} />
        : <Row key={end} label={add} tint chevron={false} onClick={other.onSelect} />;
    }
    const pressable = state === "ask" || state === "failed";
    const status = driveStatus(state);
    return (
      <div key={end} className="flex min-h-tap items-center gap-2 pr-2 pl-4">
        <span className="shrink-0">{label}</span>
        <span className="min-w-0 flex-1 py-1 text-right text-label-2">
          <span className="block wrap-anywhere">{base.name}</span>
          {status ? (
            <span role="status" className="block text-subhead">
              {pressable ? <button type="button" onClick={() => ask()} className="min-h-tap">{status}</button> : status}
            </span>
          ) : null}
        </span>
        <button type="button" aria-label={"Remove " + label.toLowerCase()} onClick={() => onBase(end, null)} className="grid size-tap shrink-0 place-items-center text-label-2">
          <span className="grid size-7 place-items-center rounded-full bg-fill"><Close className="size-4" /></span>
        </button>
      </div>
    );
  };
  return (
    <>
      <Section>
        {row("start")}
        {row("end")}
      </Section>
      <StopPicker which="pickup" title={BASE_LABEL[picking ?? "start"]} open={picking != null} onClose={() => setPicking(null)} catalog={catalog} other={undefined}
        onPick={place => { if (picking) pick(picking, { name: place, address: place }); setPicking(null); }} />
    </>
  );
}
