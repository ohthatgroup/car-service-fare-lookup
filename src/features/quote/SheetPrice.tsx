import { useState } from "react";
import { money, plainPrice } from "../../lib/money";
import { Section, SwitchRow } from "../../ui";
import { SuggestSheet, useProposals, VOTES_NEEDED } from "../community";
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
};

export function SheetPrice({ catalog, match, from, to, trip, minivan, airport, onChange, adjust, onAdjust }: Props) {
  const rule = catalog.rulesByBase.get(match.fare.from_place);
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

  // The owner's own rate, beside the sheet price. Stays with this route until the stops change.
  const [pick, setPick] = useState<PricePick>("sheet");
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState(0);
  const [suggesting, setSuggesting] = useState(false);
  const pendingVote = useProposals().data?.find(p => p.fare_id === match.fare.id);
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
  const basis: PublicFare["basis"] = useRate ? { source: "rate" } : ownPrice ? { source: "custom" } : community ? { source: "community", price: listPrice }
    : formula ? { source: "formula", price: listPrice, oneWay: plainPrice(match.fare.price), miles: match.fare.miles ?? null, minutes: match.fare.minutes ?? null, tolls: match.fare.tolls ?? null }
    : { source: "sheet", price: listPrice };
  const caption = (round ? "Round trip" : "One way")
    + (useRate ? (ratePrice ? " · your price" : own.result.hourly ? " · by the hour" : " · your rate") : ownPrice ? " · your price" : community ? " · community price" : calculated ? " · calculated" : formula ? " · formula" : " · fare sheet");
  // For the owner: what the price in use leaves per hour after gas, car recovery and time, shown once it's adjusted.
  const total = useRate && rate ? rate.total : quote.complex ? null : quote.total;
  const costs = own.status === "ready" && total != null ? own.at(total) : null;
  const adjusted = (useRate ? ratePrice : ownPrice) || extrasLines(adjust.extras).length > 0;
  const edit = () => {
    setEdits(count => count + 1);
    setEditing(true);
  };
  return (
    <>
      <PriceHero
        amount={amount}
        caption={caption}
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
        listLabel={useRate ? "Your rate" : community ? "Community price" : calculated ? "Calculated price" : formula ? "Formula price" : "Fare sheet price"}
        perHour={costs?.effectivePerHour}
        hasBreakdown={shareLines.length > 1}
        adjust={adjust}
        onAdjust={onAdjust}
        logFare={own.status === "hidden" ? undefined : useRate && rate ? rate.total : quote.total}
        more={[
          ...(own.status === "ready" ? [{ label: "Edit miles and time", onSelect: edit }] : []),
          ...(calculated ? [] : [pendingVote
            ? { label: "Price vote", detail: pendingVote.votes + " of " + VOTES_NEEDED, onSelect: () => setSuggesting(true) }
            : { label: "Suggest a price", onSelect: () => setSuggesting(true) }]),
        ]}
      />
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
      <SuggestSheet open={suggesting} onClose={() => setSuggesting(false)} fare={match.fare} route={from + " → " + to} />
    </>
  );
}
