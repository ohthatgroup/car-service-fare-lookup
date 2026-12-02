import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Info, Row, Screen, Section, SwapVertical, Wordmark } from "../../ui";
import { useCatalog, type Catalog } from "../fares";
import type { TripType } from "../pricing";
import { NO_ADJUSTMENTS, type Adjustments } from "./adjust";
import { AddPriceSheet } from "../community";
import { AboutSheet } from "./AboutSheet";
import { OwnRatePrice } from "./OwnRatePrice";
import { readRecentRoutes, rememberRoute } from "./recent";
import type { QuoteSearch } from "./route";
import { SheetPrice } from "./SheetPrice";
import { StopPicker } from "./StopPicker";
import { ZonePrice } from "./ZonePrice";

type Props = { search: QuoteSearch; onSearch: (next: QuoteSearch, replace?: boolean) => void };

export function QuoteScreen({ search, onSearch }: Props) {
  const catalog = useCatalog();
  const [picking, setPicking] = useState<"pickup" | "dropoff" | null>(null);
  const [about, setAbout] = useState(false);

  // Old zone links carry the base as gf; the drop-off is that base's zone.
  const from = search.f ?? search.gf;
  const to = search.t ?? (search.gf && catalog.data ? catalog.data.zoneLabel(search.gf) : undefined);

  const setRoute = (nextFrom: string | undefined, nextTo: string | undefined) =>
    onSearch({ f: nextFrom, t: nextTo });

  return (
    <Screen
      title={<Wordmark />}
      trailing={
        <button type="button" onClick={() => setAbout(true)} aria-label="About these prices" className="glass grid size-tap place-items-center rounded-full text-tint">
          <Info className="size-6" />
        </button>
      }
    >
      <RouteCard
        from={from}
        to={to}
        onPickup={() => setPicking("pickup")}
        onDropoff={() => setPicking("dropoff")}
        // Swapping keeps the trip's shape (round trip, mini van, zone streets);
        // the airport pickup only applies one way, so it is recalculated.
        onSwap={() => onSearch({ ...search, f: to, t: from, gf: undefined, ap: undefined })}
      />
      {catalog.data ? (
        <>
          {from && to ? (
            <RoutePrice key={from + "→" + to} catalog={catalog.data} from={from} to={to} search={search} onSearch={onSearch} />
          ) : (
            <RecentRoutes onPick={route => setRoute(route.from, route.to)} />
          )}
          <StopPicker
            which={picking ?? "pickup"}
            open={picking != null}
            onClose={() => setPicking(null)}
            catalog={catalog.data}
            other={picking === "pickup" ? to : from}
            onPick={place => {
              if (picking === "pickup") {
                setRoute(place, to);
                setPicking(to ? null : "dropoff");
              } else {
                setRoute(from, place);
                setPicking(from ? null : "pickup");
              }
            }}
          />
        </>
      ) : catalog.isError ? (
        <Section>
          <Row label="Couldn’t load prices" />
          <Row label="Try again" tint onClick={() => void catalog.refetch()} />
        </Section>
      ) : (
        <p className="px-4 text-subhead text-label-2" role="status">Loading prices…</p>
      )}
      {catalog.data && catalog.isError ? (
        <p className="px-4 text-footnote text-label-2" role="status">Offline · saved prices</p>
      ) : null}
      <AboutSheet open={about} onClose={() => setAbout(false)} />
    </Screen>
  );
}

function RouteCard({ from, to, onPickup, onDropoff, onSwap }: {
  from?: string; to?: string; onPickup: () => void; onDropoff: () => void; onSwap: () => void;
}) {
  const stop = (label: string, value: string | undefined, onClick: () => void, dot: string) => (
    <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 py-2 pr-14 pl-4 text-left active:bg-fill">
      <span className={"size-2.5 shrink-0 rounded-full " + dot} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-footnote text-label-2">{label}</span>
        <span className={"block truncate text-headline " + (value ? "font-semibold" : "text-label-3")}>{value ?? "Choose a stop"}</span>
      </span>
    </button>
  );
  return (
    <div className="relative mb-6 overflow-hidden rounded-card bg-surface">
      {stop("Pickup", from, onPickup, "bg-green")}
      <div className="mr-14 ml-10 border-t border-separator/60" />
      {stop("Drop-off", to, onDropoff, "bg-red")}
      <button
        type="button"
        onClick={onSwap}
        disabled={!from || !to}
        aria-label="Swap pickup and drop-off"
        className="absolute top-1/2 right-2 grid size-tap -translate-y-1/2 place-items-center rounded-full text-tint disabled:text-label-3"
      >
        <SwapVertical className="size-5" />
      </button>
    </div>
  );
}

function RoutePrice({ catalog, from, to, search, onSearch }: { catalog: Catalog; from: string; to: string; search: QuoteSearch; onSearch: Props["onSearch"] }) {
  const zoneBase = catalog.zoneBaseOf(to) ?? catalog.zoneBaseOf(from);
  const zoneOther = zoneBase && (catalog.zoneBaseOf(to) ? from : to);
  const match = zoneBase ? null : catalog.findFare(from, to);
  const priced = zoneBase ? catalog.resolvePlace(zoneOther ?? "") === zoneBase : !!match;
  // The driver's own price, waiting and extras stay with this route until the stops change.
  const [adjust, setAdjust] = useState<Adjustments>(NO_ADJUSTMENTS);

  useEffect(() => {
    if (priced) rememberRoute({ from, to });
  }, [priced, from, to]);

  if (zoneBase) {
    const grid = catalog.gridFor(zoneBase);
    if (!grid || !priced) return <NotListed catalog={catalog} from={from} to={to} addable={false} />;
    return (
      <ZonePrice
        grid={grid}
        label={catalog.zoneLabel(zoneBase)}
        row={search.gr}
        col={search.gc}
        onChange={change => onSearch({ ...search, ...change }, true)}
        adjust={adjust}
        onAdjust={setAdjust}
      />
    );
  }
  if (!match) {
    return <OwnRatePrice catalog={catalog} from={from} to={to} adjust={adjust} onAdjust={setAdjust} notListed={<NotListed catalog={catalog} from={from} to={to} />} />;
  }
  const trip: TripType = search.trip === "round" ? "round" : "oneway";
  return (
    <SheetPrice
      catalog={catalog}
      match={match}
      from={from}
      to={to}
      trip={trip}
      minivan={search.mv === "1"}
      airport={search.ap === "1"}
      onChange={change =>
        onSearch({
          ...search,
          trip: (change.trip ?? trip) === "round" ? "round" : undefined,
          mv: (change.minivan ?? search.mv === "1") ? "1" : undefined,
          ap: (change.airport ?? search.ap === "1") ? "1" : undefined,
        }, true)
      }
      adjust={adjust}
      onAdjust={setAdjust}
    />
  );
}

function NotListed({ catalog, from, to, addable = true }: { catalog: Catalog; from: string; to: string; addable?: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Section>
        <Row label={<>{from} → {to}</>} detail="No price" />
      </Section>
      <Section>
        {addable ? <Row label="Add this price" tint onClick={() => setAdding(true)} /> : null}
        <Link to="/help/$topic" params={{ topic: "no-price" }} className="flex min-h-tap items-center px-4 py-2.5 text-tint">
          Find a missing price
        </Link>
      </Section>
      {addable ? <AddPriceSheet open={adding} onClose={() => setAdding(false)} catalog={catalog} from={from} to={to} /> : null}
    </>
  );
}

function RecentRoutes({ onPick }: { onPick: (route: { from: string; to: string }) => void }) {
  const recent = readRecentRoutes();
  if (!recent.length) return null;
  return (
    <Section header="Recent">
      {recent.slice(0, 4).map(route => (
        <Row key={route.from + "→" + route.to} label={<>{route.from} → {route.to}</>} onClick={() => onPick(route)} />
      ))}
    </Section>
  );
}
