import { useState } from "react";
import { money, plainPrice } from "../../lib/money";
import { Section, SwitchRow } from "../../ui";
import { SuggestSheet, useProposals, VOTES_NEEDED } from "../community";
import type { Catalog, FareMatch } from "../fares";
import { airportFee, extrasLines, miniVanAddition, quoteAmount, sheetOptions, sheetQuote, type QuoteLine, type TripType } from "../pricing";
import type { Adjustments } from "./adjust";
import { useOwnRate, type RateDraft } from "./ownRate";
import { PriceHero } from "./PriceHero";
import { PricePair, type PricePick } from "./PricePair";
import { RateSheet } from "./RateSheet";
import { QuoteActions } from "./QuoteActions";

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
  const community = match.fare.origin !== "sheet";

  // The owner's own rate, beside the sheet price. Stays with this route until the stops change.
  const [pick, setPick] = useState<PricePick>("sheet");
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState(0);
  const [suggesting, setSuggesting] = useState(false);
  const pendingVote = useProposals().data?.find(p => p.fare_id === match.fare.id);
  const own = useOwnRate({ catalog, from, to, round, sheetTotal: quote.complex ? null : quote.total, draft });
  const useRate = pick === "rate" && own.status === "ready";

  const extras = extrasLines(adjust.extras);
  const extrasTotal = extras.reduce((total, line) => total + line.amount, 0);
  let amount = sheetAmount;
  let lines: QuoteLine[] = quote.lines;
  if (useRate) {
    lines = extras.length ? [{ label: "Your rate", amount: own.result.fare }, ...extras] : [];
    amount = money(own.result.fare + extrasTotal);
  }
  const shareLines = lines.filter(line => line.label !== "List price");
  const caption = (round ? "Round trip" : "One way")
    + (useRate ? (own.result.hourly ? " · by the hour" : " · your rate") : ownPrice ? " · your price" : community ? " · community price" : " · fare sheet");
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
        footnote={match.fare.note}
        pair={own.status === "hidden" ? undefined : <PricePair sheetAmount={sheetAmount} own={own} pick={useRate ? "rate" : "sheet"} onPick={setPick} onEdit={edit} />}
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
        fare={{ from, to, round, amount, lines: adjust.shareBreakdown ? shareLines : [] }}
        trip={round ? "round" : "oneway"}
        listPrice={listPrice}
        hasBreakdown={shareLines.length > 1}
        adjust={adjust}
        onAdjust={onAdjust}
        logFare={own.status === "hidden" ? undefined : useRate ? own.result.fare + extrasTotal : quote.total}
        more={[
          ...(own.status === "ready" ? [{ label: "Edit miles and time", onSelect: edit }] : []),
          pendingVote
            ? { label: "Price vote", detail: pendingVote.votes + " of " + VOTES_NEEDED, onSelect: () => setSuggesting(true) }
            : { label: "Suggest a price", onSelect: () => setSuggesting(true) },
        ]}
      />
      {options.any ? (
        <Section header="Trip">
          {options.hasRT ? (
            <SwitchRow label="Round trip" checked={round} onChange={checked => onChange({ trip: checked ? "round" : "oneway" })} />
          ) : null}
          {options.minivan && minivanAdd != null ? (
            <SwitchRow label="Mini van" detail={"+" + money(minivanAdd)} checked={minivan} onChange={value => onChange({ minivan: value })} />
          ) : null}
          {options.airport ? (
            <SwitchRow label="Airport pickup" detail={"+" + money(airportFee(rule) ?? 0)} checked={airport} onChange={value => onChange({ airport: value })} />
          ) : null}
        </Section>
      ) : null}
      <SuggestSheet open={suggesting} onClose={() => setSuggesting(false)} fare={match.fare} route={from + " → " + to} />
    </>
  );
}
