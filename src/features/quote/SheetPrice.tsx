import { money, plainPrice } from "../../lib/money";
import { Section, SwitchRow } from "../../ui";
import type { Catalog, FareMatch } from "../fares";
import { airportFee, miniVanAddition, NO_EXTRAS, quoteAmount, sheetOptions, sheetQuote, type TripType } from "../pricing";
import { PriceHero } from "./PriceHero";

type Props = {
  catalog: Catalog;
  match: FareMatch;
  from: string;
  to: string;
  trip: TripType;
  minivan: boolean;
  airport: boolean;
  onChange: (change: { trip?: TripType; minivan?: boolean; airport?: boolean }) => void;
};

export function SheetPrice({ catalog, match, from, to, trip, minivan, airport, onChange }: Props) {
  const rule = catalog.rulesByBase.get(match.fare.from_place);
  const options = sheetOptions(match, rule, trip);
  const quote = sheetQuote({ match, trip, minivan, airport, customPrice: null, extras: NO_EXTRAS }, rule);
  const round = trip === "round" && options.hasRT;
  const minivanAdd = miniVanAddition(plainPrice(match.fare.price), rule, trip);
  const community = match.fare.origin !== "sheet";
  return (
    <>
      <PriceHero
        amount={quoteAmount(quote)}
        caption={(round ? "Round trip" : "One way") + (community ? " · community price" : " · fare sheet")}
        route={<>{from} → {to}</>}
        lines={quote.lines}
        footnote={match.fare.note}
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
