import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { Row, Section } from "../../ui";
import { useAccount } from "../account";
import { useSaveRoutePrice } from "../prices";
import type { Catalog } from "../fares";
import { extrasLines, rateQuote, waitHoursOf } from "../pricing";
import type { Adjustments } from "./adjust";
import { useOwnRate, type RateDraft } from "./ownRate";
import { PriceHero } from "./PriceHero";
import { QuoteActions } from "./QuoteActions";
import { RateSheet } from "./RateSheet";
import { TripCosts } from "./TripCosts";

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
  const account = useAccount();
  const saveRoutePrice = useSaveRoutePrice();
  const [saveFailed, setSaveFailed] = useState(false);
  const own = useOwnRate({ catalog, from, to, round: false, sheetTotal: null, draft, waitHours: waitHoursOf(adjust.extras) });
  if (own.status === "hidden") return notListed;

  const edit = () => {
    setEdits(count => count + 1);
    setEditing(true);
  };
  const ready = own.status === "ready";
  // Your rate, or the price you set for the trip, then waiting and charges.
  const quote = ready ? rateQuote(own.result.fare, adjust.customPrice, "rate-oneway", adjust.extras) : null;
  const fare = quote?.total ?? null;
  const custom = quote?.lines[0]?.label === "List price";
  const lines = quote ? quote.lines.filter(line => line.label !== "List price") : [];
  // What the price leaves per hour, once the price or charges are changed.
  const trip = ready && fare != null ? own.at(fare) : null;
  const adjusted = custom || extrasLines(adjust.extras).length > 0;
  return (
    <>
      {ready && fare != null ? (
        <PriceHero amount={money(fare)} lines={lines} details={adjusted && trip ? <TripCosts trip={trip} /> : undefined}
          caption={(custom ? "One way · this quote" : own.result.hourly ? "By the hour" : "One way · your rate") + " · take-home ≈ " + money(trip?.takeHome ?? own.result.takeHome)} />
      ) : null}
      {ready ? null : notListed}
      {ready ? null : (
        <Section>
          <Row label={own.status === "loading" ? "Loading…" : "Add miles and time"} tint onClick={own.status === "loading" ? undefined : edit} />
        </Section>
      )}
      {saveFailed ? <p role="alert" className="px-4 pb-3 text-footnote text-red">Your price didn’t save. Try again.</p> : null}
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
          fare={{ from, to, round: false, amount: money(fare), lines, showLines: adjust.shareBreakdown, basis: { source: "rate" } }}
          trip="rate-oneway"
          listPrice={own.status === "ready" ? own.result.fare : null}
          listLabel="Your rate"
          perHour={trip?.effectivePerHour}
          hasBreakdown={lines.length > 1}
          adjust={adjust}
          onAdjust={onAdjust}
          logFare={fare}
          more={[
            { label: "Edit miles and time", onSelect: edit },
            ...(account.status === "signedIn" ? [{ label: "Save as My price", onSelect: () => { setSaveFailed(false); saveRoutePrice(from, to, { oneWay: quote?.lines.find(line => line.label === "Base fare")?.amount ?? fare }).catch(() => setSaveFailed(true)); } }] : []),
          ]}
        />
      ) : null}
    </>
  );
}
