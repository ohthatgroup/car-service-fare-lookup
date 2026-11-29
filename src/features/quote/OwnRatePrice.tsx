import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { Row, Section } from "../../ui";
import type { Catalog } from "../fares";
import { extrasLines, type QuoteLine } from "../pricing";
import type { Adjustments } from "./adjust";
import { useOwnRate, type RateDraft } from "./ownRate";
import { PriceHero } from "./PriceHero";
import { QuoteActions } from "./QuoteActions";
import { RateSheet } from "./RateSheet";

/**
 * A route the sheet doesn't list. Everyone is told so; the owner gets their own rate for it instead,
 * as the old calculator gave for any route.
 */
export function OwnRatePrice({ catalog, from, to, adjust, onAdjust, notListed }: {
  catalog: Catalog; from: string; to: string; adjust: Adjustments; onAdjust: (value: Adjustments) => void; notListed: ReactNode;
}) {
  const [draft, setDraft] = useState<RateDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState(0);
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
      <PriceHero
        amount={fare == null ? "—" : money(fare)}
        caption={"One way · your rate" + (ready ? " · take-home " + money(own.result.takeHome) : "")}
        route={<>{from} → {to}</>}
        lines={lines}
        footnote={
          ready ? (
            <>
              {(own.from.kind === "job" ? "Miles and time from a past job" : "Miles and time you entered") + ". Not on the fare sheet. "}
              <button type="button" onClick={edit} className="font-medium text-tint">Edit</button>
            </>
          ) : "Not on the fare sheet."
        }
      />
      {ready ? null : (
        <Section>
          <Row label={own.status === "loading" ? "Loading your costs…" : "Add miles and time"} tint onClick={own.status === "loading" ? undefined : edit} />
        </Section>
      )}
      {own.status === "ready" || own.status === "needsInputs" ? (
        <RateSheet
          key={edits}
          open={editing}
          onClose={() => setEditing(false)}
          inputs={own.status === "ready" ? own.inputs : (draft ?? {})}
          endsAtHub={own.endsAtHub}
          round={false}
          rates={own.status === "ready" ? own.result.rates : own.rates}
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
        />
      ) : null}
    </>
  );
}
