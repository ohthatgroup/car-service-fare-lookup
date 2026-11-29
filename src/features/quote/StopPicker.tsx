import { useState } from "react";
import { printedMoney } from "../../lib/money";
import { Row, SearchField, Section, Sheet } from "../../ui";
import type { Catalog } from "../fares";
import { useLedger } from "../ledger";
import { dropoffGroups } from "./dropoffs";
import { readRecentRoutes } from "./recent";
import { searchPlaces } from "./search";

type Props = {
  which: "pickup" | "dropoff";
  open: boolean;
  onClose: () => void;
  catalog: Catalog;
  /** The stop already chosen on the other end of the route, if any. */
  other: string | undefined;
  onPick: (place: string) => void;
};

export function StopPicker({ which, open, onClose, catalog, other, onPick }: Props) {
  const [query, setQuery] = useState("");
  const [browseAll, setBrowseAll] = useState(false);
  const close = () => { setQuery(""); setBrowseAll(false); onClose(); };
  const pick = (place: string) => { setQuery(""); setBrowseAll(false); onPick(place); };
  const typed = query.trim();
  const personal = useLedger().data?.settings.aliases;
  const hits = searchPlaces(catalog, typed, other, personal);
  const priceTo = (place: string) => {
    if (!other) return undefined;
    const match = catalog.exactFare(other, place);
    return match ? printedMoney(match.fare.price) : undefined;
  };

  return (
    <Sheet open={open} onClose={close} title={which === "pickup" ? "Pickup" : "Drop-off"}>
      <SearchField
        label={which === "pickup" ? "Search pickups" : "Search drop-offs"}
        placeholder="Search or type a stop"
        value={query}
        onChange={setQuery}
        onEnter={() => { const first = hits[0]?.place ?? (typed || undefined); if (first) pick(first); }}
      />
      {typed ? (
        <Section>
          {hits.slice(0, 40).map(hit => (
            <Row key={hit.place} label={hit.place} subtitle={hit.matchedName} detail={priceTo(hit.place)} onClick={() => pick(hit.place)} />
          ))}
          {!hits.some(hit => hit.matchedName == null && hit.place.toLowerCase() === typed.toLowerCase()) ? (
            <Row label={<>Use “{typed}”</>} tint onClick={() => pick(typed)} />
          ) : null}
        </Section>
      ) : which === "dropoff" && other ? (
        <DropoffSuggestions catalog={catalog} pickup={other} onPick={pick} />
      ) : (
        <PickupSuggestions catalog={catalog} other={other} browseAll={browseAll} onBrowseAll={() => setBrowseAll(true)} onPick={pick} />
      )}
    </Sheet>
  );
}

function PickupSuggestions({ catalog, other, browseAll, onBrowseAll, onPick }: {
  catalog: Catalog; other: string | undefined; browseAll: boolean; onBrowseAll: () => void; onPick: (place: string) => void;
}) {
  const recent = [...new Set(readRecentRoutes().map(route => route.from))].filter(place => place !== other).slice(0, 3);
  const bases = catalog.topPlaces.filter(place => place !== other);
  return (
    <>
      {recent.length ? (
        <Section header="Recent">
          {recent.map(place => <Row key={place} label={place} onClick={() => onPick(place)} />)}
        </Section>
      ) : null}
      <Section header="Fare sheet bases">
        {bases.map(place => <Row key={place} label={place} onClick={() => onPick(place)} />)}
      </Section>
      {browseAll ? (
        <Section header="All stops">
          {[...catalog.places].filter(place => place !== other && !bases.includes(place)).sort((a, b) => a.localeCompare(b))
            .map(place => <Row key={place} label={place} onClick={() => onPick(place)} />)}
        </Section>
      ) : (
        <Section><Row label="Browse all stops" tint onClick={onBrowseAll} /></Section>
      )}
    </>
  );
}

function DropoffSuggestions({ catalog, pickup, onPick }: { catalog: Catalog; pickup: string; onPick: (place: string) => void }) {
  const resolved = catalog.resolvePlace(pickup);
  const groups = dropoffGroups(catalog, pickup);
  const zone = catalog.gridFor(resolved);
  return (
    <>
      {zone ? (
        <Section>
          <Row label={catalog.zoneLabel(resolved)} subtitle="By street and cross street" onClick={() => onPick(catalog.zoneLabel(resolved))} />
        </Section>
      ) : null}
      {groups.map(group => (
        <Section key={group.title} header={group.title}>
          {group.rows.map(row => <Row key={row.place} label={row.place} detail={row.price} onClick={() => onPick(row.place)} />)}
        </Section>
      ))}
      {!groups.length && !zone ? (
        <p className="px-4 text-subhead text-label-2">No sheet prices from {pickup}. Search for a stop instead.</p>
      ) : null}
    </>
  );
}
