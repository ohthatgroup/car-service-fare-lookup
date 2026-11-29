import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { Row, Section } from "../../ui";
import { AddPriceSheet } from "../community";
import type { Catalog } from "../fares";
import { extrasLines, type QuoteLine } from "../pricing";
import type { Adjustments } from "./adjust";
import { useOwnRate, type RateDraft } from "./ownRate";
import { PriceHero } from "./PriceHero";
import { QuoteActions } from "./QuoteActions";
import { RateSheet } from "./RateSheet";

/**
 * A route the sheet doesn't list. The owner gets their own rate for it instead, as the old calculator
 * gave for any route, and can add the price for every driver.
 */
export function OwnRatePrice({ catalog, from, to, adjust, onAdjust, notListed }: {
  catalog: Catalog; from: string; to: string; adjust: Adjustments; onAdjust: (value: Adjustments) => void; notListed: ReactNode;
}) {
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState(0);
  const [adding, setAdding] = useState(false);
  const own = useOwnRate({ catalog, from, to, round: false, sheetTotal: null, draft });
  if (own.status === "hidden") return notListed;

  const edit = () => {
    setEdits(count => count + 1);
    setEditing(true);
  };
  const extras = extrasLines(adjust.extras);
  const extrasTotal = extras.reduce((total, line) => total + line.amount, 0);
  const ready = own.status === "ready";
  const fare = ready ? own.result.fare + extrasTotal : null;
  const lines: QuoteLine[] = ready && extras.length ? [{ label: "Your rate", amount: own.result.fare }, ...extras] : [];
  return (
    <>
      {ready ? <PriceHero amount={money(fare)} caption={(own.result.hourly ? "By the hour" : "One way · your rate") + " · take-home ≈ " + money(own.result.takeHome)} lines={lines} /> : null}
      {ready ? null : (
        <Section>
          <Row label={own.status === "loading" ? "Loading…" : "Add miles and time"} tint onClick={own.status === "loading" ? undefined : edit} />
        </Section>
      )}
      <AddPriceSheet open={adding} onClose={() => setAdding(false)} catalog={catalog} from={from} to={to} />
      {own.status === "ready" || own.status === "needsInputs" ? (
        <RateSheet
          key={edits}
          open={editing}
          onClose={() => setEditing(false)}
          inputs={own.status === "ready" ? own.inputs : (draft ?? {})}
          rates={own.status === "ready" ? own.result.rates : own.rates}
          endsAtHub={own.endsAtHub}
          round={false}
          onChange={setDraft}
        />
      ) : null}
      {fare != null ? (
        <QuoteActions
          fare={{ from, to, round: false, amount: money(fare), lines: adjust.shareBreakdown ? lines : [] }}
          trip="oneway"
          listPrice={null}
          hasBreakdown={lines.length > 1}
          adjust={adjust}
          onAdjust={onAdjust}
          logFare={fare}
          more={[{ label: "Edit miles and time", onSelect: edit }, { label: "Add this price", onSelect: () => setAdding(true) }]}
        />
      ) : null}
    </>
  );
}
