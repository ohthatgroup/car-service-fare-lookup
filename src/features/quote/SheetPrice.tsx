import { useState, type ReactNode } from "react";
import { money, plainPrice } from "../../lib/money";
import { PullDown, Section, SwitchRow, type MenuItem } from "../../ui";
import { useAccount } from "../account";
import { useSaveRoutePrice } from "../prices";
import type { Catalog, FareMatch } from "../fares";
import { airportFee, extrasLines, MINIVAN, miniVanAddition, quoteAmount, rateQuote, sheetOptions, sheetQuote, waitHoursOf, type PriceKey, type QuoteLine, type TripType } from "../pricing";
import type { Adjustments } from "./adjust";
import { useOwnRate, type RateDraft } from "./ownRate";
import type { PublicFare } from "../share";
import { PriceHero } from "./PriceHero";
import { PricePair, type PricePick } from "./PricePair";
import { LateNightRow } from "./LateNightRow";
import { RateSheet } from "./RateSheet";
import { QuoteActions } from "./QuoteActions";
import { TripCosts } from "./TripCosts";

type Props = {
  catalog: Catalog;
  match: FareMatch;
  from: string;
  to: string;
  trip: TripType;
  minivan: boolean;
  airport: boolean;
  onChange: (change: { trip?: TripType; minivan?: boolean; airport?: boolean }) => void;
  adjust: Adjustments;
  onAdjust: (value: Adjustments) => void;
  /** Where the price can come from (your or the public price, the sheet, calculated), when there's a choice. */
  sources?: readonly { value: string; label: string }[];
  source?: string;
  onSource?: (value: string) => void;
  /** A small button on the price card, such as the route's map. */
  corner?: ReactNode;
};

export function SheetPrice({ catalog, match, from, to, trip, minivan, airport, onChange, adjust, onAdjust, sources = [], source, onSource, corner }: Props) {
  // A route from a base takes that base's rules; any other (an address, a saved or calculated price) takes the
  // first base's, so the minivan addition is there on every trip.
  const rule = catalog.rulesByBase.get(match.fare.from_place) ?? catalog.rulesByBase.values().next().value;
  const options = sheetOptions(match, rule, trip);
  const round = trip === "round" && options.hasRT;
  const quote = sheetQuote({ match, trip, minivan, airport, customPrice: adjust.customPrice, extras: adjust.extras }, rule);
  const sheetAmount = quoteAmount(quote);
  const listPrice = plainPrice(round ? match.fare.round_trip : match.fare.price);
  const ownPrice = adjust.customPrice?.trip === (round ? "round" : "oneway") && adjust.customPrice.price > 0;
  const minivanAdd = miniVanAddition(plainPrice(match.fare.price), rule, trip);
  const community = match.fare.origin === "community";
  // A route the sheet doesn't list, priced by the formula from its Google drive.
  const calculated = match.fare.origin === "calculated";
  const formula = match.fare.origin === "formula" || calculated;
  // A saved price: the driver's own, or the owner's public fare.
  const mine = match.fare.origin === "mine";
  const publicPrice = match.fare.origin === "public";
  const known = mine || publicPrice;

  // The owner's own rate, beside the sheet price. Stays with this route until the stops change.
  const [pick, setPick] = useState<PricePick>("sheet");
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState(0);
  const [saving, setSaving] = useState<"idle" | "failed">("idle");
  const account = useAccount();
  const saveRoutePrice = useSaveRoutePrice();
  const own = useOwnRate({ catalog, from, to, round, sheetTotal: quote.complex ? null : quote.total, draft, waitHours: waitHoursOf(adjust.extras), listed: match.fare });
  const useRate = pick === "rate" && own.status === "ready";

  // Your rate as quoted: the price you set for it, if any, then waiting and charges, as the sheet price has them.
  const rateKey: PriceKey = round ? "rate-round" : "rate-oneway";
  const rate = own.status === "ready" ? rateQuote(own.result.fare, adjust.customPrice, rateKey, adjust.extras) : null;
  const ratePrice = rate?.lines[0]?.label === "List price";
  let amount = sheetAmount;
  let lines: QuoteLine[] = quote.lines;
  if (useRate && rate) {
    lines = rate.lines;
    amount = money(rate.total);
  }
  const shareLines = lines.filter(line => line.label !== "List price");
  // Where the base price came from, for the rider's breakdown.
  const basis: PublicFare["basis"] = useRate ? { source: "rate" } : ownPrice ? { source: "custom" } : known ? { source: "custom", price: listPrice }
    : community ? { source: "community", price: listPrice }
    : formula ? { source: "formula", price: listPrice, oneWay: plainPrice(match.fare.price), miles: match.fare.miles ?? null, minutes: match.fare.minutes ?? null, tolls: match.fare.tolls ?? null }
    : { source: "sheet", price: listPrice };
  const caption = (round ? "Round trip" : "One way")
    + (useRate ? (ratePrice ? " · your price" : own.result.hourly ? " · by the hour" : " · your rate") : ownPrice ? " · your price" : mine ? " · your price" : publicPrice ? " · public price" : community ? " · community price" : calculated ? " · calculated" : formula ? " · formula" : " · fare sheet");
  // For the owner: what the price in use leaves per hour after gas, car recovery and time, shown once it's adjusted.
  const total = useRate && rate ? rate.total : quote.complex ? null : quote.total;
  const costs = own.status === "ready" && total != null ? own.at(total) : null;
  const adjusted = (useRate ? ratePrice : ownPrice) || extrasLines(adjust.extras).length > 0;
  const edit = () => {
    setEdits(count => count + 1);
    setEditing(true);
  };
  // The price in use (before waiting and charges) becomes your saved price for this trip; the owner's is public.
  const basePrice = lines.find(line => line.label === "Base fare")?.amount ?? null;
  const savePrice = (price: number | null) => {
    setSaving("idle");
    saveRoutePrice(from, to, round ? { round: price } : { oneWay: price }).then(() => onSource?.("known"), () => setSaving("failed"));
  };
  const priceItems: MenuItem[] = account.status !== "signedIn" ? [] : [
    ...(basePrice != null && !(mine && !ownPrice && !useRate) ? [{ label: "Save price", onSelect: () => savePrice(basePrice) }] : []),
    ...(mine ? [{ label: "Remove saved price", onSelect: () => savePrice(null) }] : []),
  ];
  const captionNode = sources.length > 1 && source && onSource
    ? <PullDown label="Price" title={caption} value={source} options={sources} onChange={onSource} />
    : caption;
  return (
    <>
      <PriceHero
        amount={amount}
        caption={captionNode}
        corner={corner}
        lines={lines}
        details={adjusted && costs ? <TripCosts trip={costs} /> : undefined}
        footnote={match.fare.note}
        pair={own.status === "hidden" ? undefined : (
          <PricePair sheetAmount={sheetAmount} rateAmount={rate ? money(rate.total) : undefined}
            rateTakeHome={rate && own.status === "ready" ? own.at(rate.total).takeHome : undefined}
            own={own} pick={useRate ? "rate" : "sheet"} onPick={setPick} onEdit={edit} />
        )}
      />
      {own.status === "ready" || own.status === "needsInputs" ? (
        <RateSheet
          key={edits}
          open={editing}
          onClose={() => setEditing(false)}
          inputs={own.status === "ready" ? own.inputs : (draft ?? {})}
          rates={own.status === "ready" ? own.result.rates : own.rates}
          endsAtHub={own.endsAtHub}
          round={round}
          onChange={next => {
            setDraft(next);
            setPick("rate");
          }}
        />
      ) : null}
      <QuoteActions
        fare={{ from, to, round, amount, lines: shareLines, showLines: adjust.shareBreakdown, basis }}
        trip={useRate ? rateKey : round ? "round" : "oneway"}
        listPrice={useRate && own.status === "ready" ? own.result.fare : listPrice}
        listLabel={useRate ? "Your rate" : mine ? "Your price" : publicPrice ? "Public price" : community ? "Community price" : calculated ? "Calculated price" : formula ? "Formula price" : "Fare sheet price"}
        perHour={costs?.effectivePerHour}
        hasBreakdown={shareLines.length > 1}
        adjust={adjust}
        onAdjust={onAdjust}
        logFare={own.status === "hidden" ? undefined : useRate && rate ? rate.total : quote.total}
        more={[
          ...(own.status === "ready" ? [{ label: "Edit miles and time", onSelect: edit }] : []),
          ...priceItems,
        ]}
      />
      {saving === "failed" ? <p role="alert" className="px-4 pb-3 text-footnote text-red">Your price didn’t save. Try again.</p> : null}
      <Section header="Trip">
        {options.hasRT ? (
          <SwitchRow label="Round trip" checked={round} onChange={checked => onChange({ trip: checked ? "round" : "oneway" })} />
        ) : null}
        {options.minivan && minivanAdd != null ? (
          <SwitchRow label={MINIVAN} subtitle={"+" + money(minivanAdd)} checked={minivan} onChange={value => onChange({ minivan: value })} />
        ) : null}
        {options.airport ? (
          <SwitchRow label="Airport pickup" subtitle={"+" + money(airportFee(rule) ?? 0)} checked={airport} onChange={value => onChange({ airport: value })} />
        ) : null}
        <LateNightRow adjust={adjust} onAdjust={onAdjust} />
      </Section>
    </>
  );
}
