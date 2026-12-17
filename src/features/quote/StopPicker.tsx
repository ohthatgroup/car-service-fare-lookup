import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { printedMoney } from "../../lib/money";
import { Row, SearchField, Section, Sheet } from "../../ui";
import { pickPlace, searchPlaces, suggestPlaces, useGoogleKey, type Catalog, type PlaceSuggestion } from "../fares";
import { useLedger } from "../ledger";
import { dropoffGroups } from "./dropoffs";
import { readRecentRoutes } from "./recent";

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
  const google = useAddressSuggestions(typed, open);
  const settings = useLedger().data?.settings;
  const hits = searchPlaces(catalog, typed, other, settings);
  const priceTo = (place: string) => {
    if (!other) return undefined;
    const match = catalog.exactFare(other, place);
    return match ? printedMoney(match.fare.price) : undefined;
  };

  const search = (
    <SearchField
      label={which === "pickup" ? "Search pickups" : "Search drop-offs"}
      placeholder="Search"
      value={query}
      onChange={setQuery}
      onEnter={() => { const first = hits[0]?.place ?? (typed || undefined); if (first) pick(first); }}
    />
  );
  return (
    <Sheet open={open} onClose={close} title={which === "pickup" ? "Pickup" : "Drop-off"} fullscreen headerExtra={search}>
      {typed ? (
        <>
          {hits.length || !google.usable ? (
            <Section>
              {hits.slice(0, 40).map(hit => (
                <Row key={hit.place} label={hit.place} subtitle={hit.matchedName} detail={priceTo(hit.place)} onClick={() => pick(hit.place)} />
              ))}
              {!google.usable && !hits.some(hit => hit.matchedName == null && hit.place.toLowerCase() === typed.toLowerCase()) ? (
                <Row label={<>Use “{typed}”</>} tint onClick={() => pick(typed)} />
              ) : null}
            </Section>
          ) : null}
          {google.usable && (google.suggestions.length || google.failed) ? (
            <Section>
              {google.suggestions.map(suggestion => (
                <Row key={suggestion.placeId} label={suggestion.main} subtitle={suggestion.secondary || undefined}
                  onClick={google.picking ? undefined : () => void google.pick(suggestion).then(pick, () => undefined)} />
              ))}
              {google.failed ? <Row label={<span className="text-red">{google.failed}</span>} /> : null}
            </Section>
          ) : null}
        </>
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
        {browseAll ? null : <Row label="Browse all stops" tint onClick={onBrowseAll} />}
      </Section>
      {browseAll ? (
        <Section header="All stops">
          {[...catalog.places].filter(place => place !== other && !bases.includes(place)).sort((a, b) => a.localeCompare(b))
            .map(place => <Row key={place} label={place} onClick={() => onPick(place)} />)}
        </Section>
      ) : null}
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
          <Row label={catalog.zoneLabel(resolved)} onClick={() => onPick(catalog.zoneLabel(resolved))} />
        </Section>
      ) : null}
      {groups.map(group => (
        <Section key={group.title} header={group.title}>
          {group.rows.map(row => <Row key={row.place} label={row.place} detail={row.price} onClick={() => onPick(row.place)} />)}
        </Section>
      ))}
      {!groups.length && !zone ? (
        <p className="px-4 text-subhead text-label-2">No prices from {pickup}</p>
      ) : null}
    </>
  );
}

/**
 * Google's address suggestions for what's typed, on the driver's own key: three letters or more, a moment after the
 * last key. One typing session runs until an address is picked; the pick keeps that address's place id.
 */
function useAddressSuggestions(typed: string, open: boolean) {
  const key = useGoogleKey();
  const usable = key.usable && open;
  const session = useRef<string>(crypto.randomUUID());
  const [settled, setSettled] = useState("");
  const [picking, setPicking] = useState(false);
  const [pickFailed, setPickFailed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const asking = usable && settled.length >= 3 && settled === typed;
  const suggestions = useQuery({
    queryKey: ["place-suggestions", settled],
    queryFn: () => suggestPlaces(settled, session.current),
    enabled: asking,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const pick = async (suggestion: PlaceSuggestion) => {
    setPicking(true);
    setPickFailed(false);
    try {
      const label = await pickPlace(suggestion, session.current);
      session.current = crypto.randomUUID();
      return label;
    } catch (error) {
      setPickFailed(true);
      throw error;
    } finally {
      setPicking(false);
    }
  };
  return {
    usable,
    suggestions: asking || typed.length >= 3 ? suggestions.data ?? [] : [],
    picking,
    pick,
    failed: pickFailed ? "Couldn’t keep that address" : suggestions.isError && typed.length >= 3 ? "No suggestions" : null,
  };
}
