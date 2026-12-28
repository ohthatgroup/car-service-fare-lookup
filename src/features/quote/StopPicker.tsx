import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { printedMoney } from "../../lib/money";
import { Row, SearchField, Section, Sheet } from "../../ui";
import { pickPlace, searchPlaces, suggestPlaces, useGoogleKey, type Catalog, type PlaceSuggestion } from "../fares";
import { useLedger } from "../ledger";
import { dropoffGroups } from "./dropoffs";
import { readPickedAddresses, readRecentRoutes, rememberPickedAddress } from "./recent";

type Props = {
  which: "pickup" | "dropoff";
  open: boolean;
  onClose: () => void;
  catalog: Catalog;
  /** The stop already chosen on the other end of the route, if any. */
  other: string | undefined;
  onPick: (place: string) => void;
  /** In place of Pickup or Drop-off, when it picks another kind of place. */
  title?: string;
};

export function StopPicker({ which, open, onClose, catalog, other, onPick, title }: Props) {
  const [query, setQuery] = useState("");
  const [browseAll, setBrowseAll] = useState(false);
  const close = () => { setQuery(""); setBrowseAll(false); onClose(); };
  const pick = (place: string) => { setQuery(""); setBrowseAll(false); onPick(place); };
  const typed = query.trim();
  const google = useAddressSearch(typed, open);
  const settings = useLedger().data?.settings;
  const hits = searchPlaces(catalog, typed, other, settings);
  // Addresses picked from Google before, on this phone: they match as you type, with no call to Google.
  const picked = typed ? readPickedAddresses().filter(label => label.toLowerCase().includes(typed.toLowerCase()) && label !== other).slice(0, 8) : [];
  const priceTo = (place: string) => {
    if (!other) return undefined;
    const match = catalog.exactFare(other, place);
    return match ? printedMoney(match.fare.price) : undefined;
  };

  const search = (
    <SearchField
      label={title ? "Search places" : which === "pickup" ? "Search pickups" : "Search drop-offs"}
      placeholder="Search"
      value={query}
      onChange={setQuery}
      onEnter={() => { const first = hits[0]?.place ?? (typed || undefined); if (first) pick(first); }}
    />
  );
  return (
    <Sheet open={open} onClose={close} title={title ?? (which === "pickup" ? "Pickup" : "Drop-off")} fullscreen headerExtra={search}>
      {typed ? (
        <>
          {hits.length || picked.length || !google.usable ? (
            <Section>
              {hits.slice(0, 40).map(hit => (
                <Row key={hit.place} label={hit.place} subtitle={hit.matchedName} detail={priceTo(hit.place)} onClick={() => pick(hit.place)} />
              ))}
              {picked.map(label => <Row key={label} label={label} onClick={() => pick(label)} />)}
              {!google.usable && !hits.some(hit => hit.matchedName == null && hit.place.toLowerCase() === typed.toLowerCase()) ? (
                <Row label={<>Use “{typed}”</>} tint onClick={() => pick(typed)} />
              ) : null}
            </Section>
          ) : null}
          {google.usable && typed.length >= 3 ? (
            <Section>
              {google.suggestions?.map(suggestion => (
                <Row key={suggestion.placeId} label={suggestion.main} subtitle={suggestion.secondary || undefined}
                  onClick={google.picking ? undefined : () => void google.pick(suggestion).then(pick, () => undefined)} />
              ))}
              {google.suggestions?.length === 0 ? <Row label={<span className="text-red">No matches</span>} /> : null}
              {google.failed ? <Row label={<span className="text-red">{google.failed}</span>} onClick={google.search} /> : null}
              {google.suggestions == null && !google.failed ? (
                <Row label={google.searching ? "Searching…" : "Search Google"} tint={!google.searching} onClick={google.searching ? undefined : google.search} />
              ) : null}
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
 * Google's addresses for what's typed, on the driver's own key, only when Search Google is pressed: one ask per
 * press, never while typing. One session runs until an address is picked; the pick keeps that address's place id
 * and remembers it on this phone.
 */
function useAddressSearch(typed: string, open: boolean) {
  const key = useGoogleKey();
  const usable = key.usable && open;
  const session = useRef<string>(crypto.randomUUID());
  const [picking, setPicking] = useState(false);
  const [pickFailed, setPickFailed] = useState(false);
  const search = useMutation({ mutationFn: (input: string) => suggestPlaces(input, session.current) });
  // An answer is for the words it was asked about; new words show the Search Google row again.
  const current = search.variables === typed;
  const pick = async (suggestion: PlaceSuggestion) => {
    setPicking(true);
    setPickFailed(false);
    try {
      const label = await pickPlace(suggestion, session.current);
      rememberPickedAddress(label);
      session.current = crypto.randomUUID();
      search.reset();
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
    suggestions: current && search.isSuccess ? search.data : null,
    searching: current && search.isPending,
    search: () => search.mutate(typed),
    picking,
    pick,
    failed: pickFailed ? "Couldn’t keep that address" : current && search.isError ? "Didn’t work · Try again" : null,
  };
}
