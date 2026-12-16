import { useEffect, useState } from "react";
import { Glass, Info, Row, Screen, Section, SwapVertical, Wordmark } from "../../ui";
import { money, plainPrice, printedMoney } from "../../lib/money";
import { useAccount } from "../account";
import { calculatedFare, formulaRoundTrip, useCatalog, useDrive, type Catalog, type FareMatch } from "../fares";
import { knownPrice, useRoutePrices, type KnownPrice } from "../prices";
import { SavePriceSheet } from "./SavePriceSheet";
import type { TripType } from "../pricing";
import { NO_ADJUSTMENTS, type Adjustments } from "./adjust";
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
        <button type="button" onClick={() => setAbout(true)} aria-label="About these prices" data-glass-host="" className="glass grid size-tap place-items-center rounded-full text-tint">
          <Glass />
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
        <span className={"block text-headline wrap-anywhere text-pretty " + (value ? "font-semibold" : "text-label-3")}>{value ?? "Choose a stop"}</span>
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
    if (!grid || !priced) return <NotListed from={from} to={to} />;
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
  return <PricedRoute catalog={catalog} sheet={match} from={from} to={to} search={search} onSearch={onSearch} adjust={adjust} onAdjust={setAdjust} />;
}

type PriceProps = { catalog: Catalog; from: string; to: string; search: QuoteSearch; onSearch: Props["onSearch"]; adjust: Adjustments; onAdjust: (value: Adjustments) => void };
type Source = "known" | "sheet" | "calculated";

/**
 * A route's price, from whichever source is picked: a saved price (yours, else the owner's public fare), the
 * fare sheet, or the formula from Google's drive. The first there is the one shown; the caption picks another.
 * With none, the owner's own rate or "No price".
 */
function PricedRoute({ catalog, sheet, from, to, search, onSearch, adjust, onAdjust }: PriceProps & { sheet: FareMatch | null }) {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const prices = useRoutePrices();
  const known = prices.data ? knownPrice(prices.data, userId, from, to) : null;
  // A formula row on the sheet is already the calculated price; any other route asks for its drive.
  const sheetIsFormula = sheet?.fare.origin === "formula" && sheet.fare.miles != null;
  const drive = useDrive(from, to, !sheetIsFormula);
  const calculated = drive.data ? calculatedFare(from, to, drive.data) : null;
  const [picked, setPicked] = useState<Source | null>(null);

  const matches: Partial<Record<Source, FareMatch>> = {};
  const base = sheet ?? calculated;
  if (known) matches.known = knownFare(base, from, to, known);
  if (sheet) matches.sheet = sheet;
  if (calculated && !sheetIsFormula) matches.calculated = calculated;
  const sources = (["known", "sheet", "calculated"] as const).filter(key => matches[key]);
  const source = picked && matches[picked] ? picked : sources[0];

  if (!source) {
    if (prices.isPending || (!sheetIsFormula && drive.isPending)) return <p className="px-4 text-subhead text-label-2" role="status">Loading price…</p>;
    return <OwnRatePrice catalog={catalog} from={from} to={to} adjust={adjust} onAdjust={onAdjust} notListed={<NotListed from={from} to={to} />} />;
  }
  const round = search.trip === "round";
  const label = (key: Source) => {
    const fare = matches[key]?.fare;
    const price = fare ? (round && fare.round_trip ? fare.round_trip : fare.price) : "";
    const name = key === "known" ? (known?.mine ? "Your price" : "Public price") : key === "calculated" ? "Calculated"
      : sheet?.fare.origin === "formula" ? "Formula" : sheet?.fare.origin === "community" ? "Community price" : "Sheet price";
    return name + " · " + printedMoney(price);
  };
  return (
    <ListedPrice key={source} catalog={catalog} match={matches[source] as FareMatch} from={from} to={to} search={search} onSearch={onSearch} adjust={adjust} onAdjust={onAdjust}
      sources={sources.map(key => ({ value: key, label: label(key) }))} source={source} onSource={value => setPicked(value as Source)} />
  );
}

/** A saved price in the shape the quote prices routes: on the sheet's or the formula's row, so trip options still apply. */
function knownFare(base: FareMatch | null, from: string, to: string, known: KnownPrice): FareMatch {
  const fare = base?.fare ?? { id: 0, from_place: from, to_place: to, category: "", note: null, origin: "", price: "", round_trip: null, miles: null, minutes: null, tolls: null };
  const oneWay = known.oneWay ?? plainPrice(fare.price);
  const round = known.round ?? (known.oneWay != null ? formulaRoundTrip(known.oneWay) : plainPrice(fare.round_trip));
  return {
    reversed: base?.reversed ?? false,
    fare: { ...fare, origin: known.mine ? "mine" : "public", price: oneWay != null ? money(oneWay) : fare.price, round_trip: round != null ? money(round) : null, note: null },
  };
}

function ListedPrice({ catalog, match, from, to, search, onSearch, adjust, onAdjust: setAdjust, sources, source, onSource }: PriceProps & {
  match: FareMatch; sources?: readonly { value: string; label: string }[]; source?: string; onSource?: (value: string) => void;
}) {
  // An old link may ask for a round trip on a route the sheet prices one way only.
  const trip: TripType = search.trip === "round" && match.fare.round_trip ? "round" : "oneway";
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
      sources={sources}
      source={source}
      onSource={onSource}
    />
  );
}

/** A route with no price anywhere. A signed-in driver can set one; the owner's becomes the public fare. */
function NotListed({ from, to }: { from: string; to: string }) {
  const account = useAccount();
  const [setting, setSetting] = useState(false);
  return (
    <>
      <Section>
        <Row label={<>{from} → {to}</>} detail="No price" />
      </Section>
      {account.status === "signedIn" ? (
        <>
          <Section>
            <Row label="Set a price" tint onClick={() => setSetting(true)} />
          </Section>
          <SavePriceSheet open={setting} onClose={() => setSetting(false)} from={from} to={to} />
        </>
      ) : null}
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
