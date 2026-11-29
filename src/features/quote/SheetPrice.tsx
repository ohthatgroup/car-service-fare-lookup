import { money, plainPrice } from "../../lib/money";
import { Section, SwitchRow } from "../../ui";
import type { Catalog, FareMatch } from "../fares";
import { airportFee, miniVanAddition, quoteAmount, sheetOptions, sheetQuote, type TripType } from "../pricing";
import type { Adjustments } from "./adjust";
import { PriceHero } from "./PriceHero";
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
  const amount = quoteAmount(quote);
  const lines = quote.lines.filter(line => line.label !== "List price");
  const listPrice = plainPrice(round ? match.fare.round_trip : match.fare.price);
  const ownPrice = adjust.customPrice?.trip === (round ? "round" : "oneway") && adjust.customPrice.price > 0;
  const minivanAdd = miniVanAddition(plainPrice(match.fare.price), rule, trip);
  const community = match.fare.origin !== "sheet";
  return (
    <>
      <PriceHero
        amount={amount}
        caption={(round ? "Round trip" : "One way") + (ownPrice ? " · your price" : community ? " · community price" : " · fare sheet")}
        route={<>{from} → {to}</>}
        lines={quote.lines}
        footnote={match.fare.note}
      />
      <QuoteActions
        fare={{ from, to, round, amount, lines: adjust.shareBreakdown ? lines : [] }}
        trip={round ? "round" : "oneway"}
        listPrice={listPrice}
        hasBreakdown={lines.length > 1}
        adjust={adjust}
        onAdjust={onAdjust}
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
    </>
  );
}
