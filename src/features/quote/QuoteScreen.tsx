import { useEffect, useState } from "react";
import { Glass, Info, Row, Screen, Section, SwapVertical, Wordmark } from "../../ui";
import { money, plainPrice } from "../../lib/money";
import { useAccount } from "../account";
import { calculatedFare, formulaOneWay, formulaRoundTrip, isLocal, LOCAL_ROUTE, useCatalog, useDrive, useGetPrice, type Catalog, type FareMatch } from "../fares";
import { knownPrice, useRoutePrices, type KnownPrice } from "../prices";
import { useLedger } from "../ledger";
import { RouteMapButton } from "./RouteMapButton";
import { SavePriceSheet } from "./SavePriceSheet";
import { NO_ADJUSTMENTS, withBase, type Adjustments } from "./adjust";
import { useBaseDrives } from "./bases";
import { AboutSheet } from "./AboutSheet";
import { OwnRatePrice } from "./OwnRatePrice";
import { readRecentRoutes, rememberRoute } from "./recent";
import type { QuoteSearch } from "./route";
import { getPriceAmount, QuotePrice, SOURCE_LABEL, type GetPrice, type PriceSource, type RoutePriceChoice } from "./QuotePrice";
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
  const breakdownOnLinks = useLedger().data?.settings.breakdownOnLinks ?? false;
  const [adjust, setAdjust] = useState<Adjustments>(() => ({ ...NO_ADJUSTMENTS, shareBreakdown: breakdownOnLinks }));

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

/**
 * A route's prices: calculated by the formula from Google's drive, a saved price (your own, else the owner's base
 * price), and the fare sheet's where it lists the route. The quote starts with the saved price, else the calculated
 * one, else the sheet's (a ride inside Borough Park starts with the sheet's Local price); the others are rows under it, and a tap uses one instead.
 * Google is only asked on a press of Get price; a drive it gave is kept, for everyone, and reads at no cost.
 */
function PricedRoute({ catalog, sheet: listed, from, to, search, onSearch, adjust, onAdjust }: PriceProps & { sheet: FareMatch | null }) {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const prices = useRoutePrices();
  const known = prices.data ? knownPrice(prices.data, userId, from, to) : null;
  const drive = useDrive(from, to);
  const asking = useGetPrice(from, to);
  const driveData = drive.data?.kind === "drive" ? drive.data.drive : null;
  const calculated = driveData ? calculatedFare(from, to, driveData) : null;
  const local = !listed && isLocal(driveData?.polyline) ? catalog.exactFare(...LOCAL_ROUTE) : null;
  const sheet = listed ?? local;
  const getPrice: GetPrice | undefined = asking.isPending ? { state: "busy", onPress: () => undefined }
    : drive.data?.kind === "notFound" ? { state: "notFound", onPress: () => undefined }
    : drive.data?.kind === "none" && drive.data.ready ? { state: asking.isError ? "failed" : "ready", onPress: () => asking.mutate() }
    : undefined;
  // The price a tap on its row chose.
  const [picked, setPicked] = useState<PriceSource | null>(null);
  const round = search.trip === "round";
  const bases = useBaseDrives({ from, to, round, bases: adjust.bases });
  const minivanDefault = useLedger().data?.settings.minivanDefault ?? (userId != null);

  const fallback = calculated ? null : drive.isPending ? null : sheet;
  const base = calculated ?? fallback;
  const knownMatch = known ? knownFare(base, from, to, known) : null;
  // The price list also holds prices the formula worked out, which stand in for a calculated one: only the sheet's own are the sheet's.
  const onSheet = sheet?.fare.origin !== "formula";
  const priceOf = (source: PriceSource, match: FareMatch | null): RoutePriceChoice[] => (match ? [{ source, match: withRoundTrip(match) }] : []);
  const choices = [
    ...priceOf("calculated", calculated),
    ...priceOf("formula", onSheet ? null : fallback),
    ...(known ? priceOf(known.kind, knownMatch) : []),
    // Until the drive is read, the sheet's price waits with it, so the quote doesn't open on one price and turn to another.
    ...priceOf("sheet", onSheet && sheet && !drive.isPending ? sheetFare(sheet, calculated) : null),
  ];
  const shown = choices.find(choice => choice.source === picked) ?? choices.find(choice => choice.source === known?.kind) ?? (local ? choices.find(choice => choice.source === "sheet") : undefined) ?? choices[0];

  if (!shown) {
    if (prices.isPending || drive.isPending) return <p className="px-4 text-subhead text-label-2" role="status">Loading price…</p>;
    return (
      <>
        {getPrice ? <GetPriceRow getPrice={getPrice} /> : null}
        <OwnRatePrice catalog={catalog} from={from} to={to} adjust={adjust} onAdjust={onAdjust} notListed={<NotListed from={from} to={to} named={!getPrice} />} />
      </>
    );
  }
  const minivan = search.mv === "1" ? true : search.mv === "0" ? false : minivanDefault;
  return (
    <QuotePrice
      key={shown.source}
      catalog={catalog}
      price={shown}
      prices={choices}
      onPick={setPicked}
      from={from}
      to={to}
      round={round}
      onRound={checked => onSearch({ ...search, trip: checked ? "round" : undefined }, true)}
      minivan={minivan}
      onMinivan={value => onSearch({ ...search, mv: value === minivanDefault ? undefined : value ? "1" : "0" }, true)}
      adjust={adjust}
      onAdjust={onAdjust}
      getPrice={calculated ? undefined : getPrice}
      bases={bases}
      corner={<RouteMapButton catalog={catalog} drive={driveData} round={round} bases={bases} onBase={(end, base) => onAdjust(withBase(adjust, end, base))} />}
      onSaved={() => setPicked(null)}
    />
  );
}

/** Every quote can be a return: a price with no round trip gets the formula's, half again, to the nearest $5. */
function withRoundTrip(match: FareMatch): FareMatch {
  if (match.fare.round_trip) return match;
  const oneWay = plainPrice(match.fare.price);
  return oneWay == null ? match : { ...match, fare: { ...match.fare, round_trip: money(formulaRoundTrip(oneWay)) } };
}

/** A saved price in the shape the quote prices routes: on the formula's or the sheet's row, so its miles stay. */
function knownFare(base: FareMatch | null, from: string, to: string, known: KnownPrice): FareMatch {
  const fare = base?.fare ?? { id: 0, from_place: from, to_place: to, category: "", note: null, origin: "", price: "", round_trip: null, miles: null, minutes: null, tolls: null };
  const oneWay = known.oneWay ?? (known.round != null ? null : plainPrice(fare.price));
  const round = known.round ?? (oneWay != null ? formulaRoundTrip(oneWay) : plainPrice(fare.round_trip));
  const one = oneWay ?? (round != null ? formulaOneWay(round) : null);
  return {
    reversed: base?.reversed ?? false,
    fare: { ...fare, origin: known.kind, price: one != null ? money(one) : fare.price, round_trip: round != null ? money(round) : null, note: null },
  };
}

/** The sheet's price on the kept drive, where there is one, so what the trip costs is the same whichever price is used. */
function sheetFare(sheet: FareMatch, calculated: FareMatch | null): FareMatch {
  if (!calculated) return sheet;
  const { miles, minutes, tolls, tolls_out, tolls_back } = calculated.fare;
  return { ...sheet, fare: { ...sheet.fare, miles, minutes, tolls, tolls_out, tolls_back } };
}

/** A route with no price yet: one press asks Google, then the price shows, or Not found in red. */
function GetPriceRow({ getPrice }: { getPrice: GetPrice }) {
  const pressable = getPrice.state === "ready" || getPrice.state === "failed";
  return (
    <Section>
      <Row label={SOURCE_LABEL.calculated} detail={getPriceAmount(getPrice.state)} onClick={pressable ? getPrice.onPress : undefined} />
    </Section>
  );
}

/** A route with no price anywhere. A signed-in driver can set one; the owner's becomes the public fare. */
function NotListed({ from, to, named = true }: { from: string; to: string; named?: boolean }) {
  const account = useAccount();
  const [setting, setSetting] = useState(false);
  return (
    <>
      {named ? (
        <Section>
          <Row label={<>{from} → {to}</>} detail="No price" />
        </Section>
      ) : null}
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
