import { money, plainPrice } from "../../lib/money";
import { Row, Section, Sheet } from "../../ui";
import { formulaParts, formulaRoundTrip, roundTripLabel } from "../fares";
import { sheetPdfFor } from "./sheetPdf";
import { lineLabel, type PublicFare } from "./publicFare";

const SOURCE = { sheet: "Price sheet", formula: "Formula", community: "Community price", zone: "Zone fare", rate: "Driver's rate", custom: "Driver's price" } as const;
const BASE_LABELS = new Set(["Base fare", "Zone fare"]);

/** What the rider sees behind the (i) on a shared fare: how this price was made, part by part, to its total. */
export function BreakdownSheet({ fare, open, onClose }: { fare: PublicFare; open: boolean; onClose: () => void }) {
  const lines = (fare.lines ?? []).filter(line => line.label !== "List price");
  const baseLine = lines.find(line => BASE_LABELS.has(line.label));
  const added = lines.filter(line => line !== baseLine);
  const basis = fare.basis;
  const trip = fare.round ? "Round trip" : "One way";
  const total = plainPrice(fare.amount);

  const formula = basis?.source === "formula" && basis.miles != null && basis.minutes != null && basis.oneWay != null
    ? formulaParts(basis.miles, basis.minutes, basis.tolls ?? 0, basis.oneWay, basis.area)
    : null;
  const roundTrip = formula && fare.round ? formulaRoundTrip(formula.price, undefined, basis?.area) : null;
  // The trip's own price: as shared, else as the formula or the sheet made it, else (the driver's own price) the whole.
  const base = baseLine?.amount ?? (formula ? (roundTrip ?? formula.price) : null) ?? basis?.price
    ?? (!lines.length && (basis?.source === "custom" || basis?.source === "rate") ? total : null);
  // A driver who didn't share the add-ons still shows what they come to, so the parts reach the total.
  const rest = !added.length && base != null && total != null && total - base > 0 ? total - base : null;
  const go = (url: string) => window.open(url, "_blank", "noopener");

  return (
    <Sheet open={open} onClose={onClose} title="Breakdown" closeLabel="Close">
      {formula ? (
        <Section header={SOURCE.formula}>
          {formula.parts.map(part => <Row key={part.label} label={part.label} detail={(part.amount < 0 ? "−" : "") + money(Math.abs(part.amount))} />)}
          <Row label="One way" detail={money(formula.price)} />
          {roundTrip != null ? <Row label={roundTripLabel(basis?.area)} detail={money(roundTrip)} /> : null}
          <Row label={basis?.area ? "Miles" : "Miles and minutes"} detail="Google Maps" />
        </Section>
      ) : basis ? (
        <Section header={SOURCE[basis.source]}>
          {basis.source === "sheet" ? <Row label="Price sheets" detail="PDF" onClick={() => go(sheetPdfFor(basis.sheetOf ?? fare.from, fare.to))} /> : null}
          {base != null ? <Row label={trip} detail={money(base)} /> : null}
        </Section>
      ) : baseLine ? (
        <Section>
          <Row label={trip} detail={money(baseLine.amount)} />
        </Section>
      ) : null}
      {added.length || rest != null ? (
        <Section>
          {added.map((line, index) => <Row key={index + line.label} label={lineLabel(line.label)} detail={money(line.amount)} />)}
          {rest != null ? <Row label="Add-ons" detail={money(rest)} /> : null}
        </Section>
      ) : null}
      <Section>
        <Row label={<span className="font-semibold">Total</span>} detail={<span className="font-semibold text-label">{fare.amount}</span>} />
      </Section>
    </Sheet>
  );
}
