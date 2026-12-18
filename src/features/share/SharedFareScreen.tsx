import { useState } from "react";
import { usePricing } from "../pricing";
import { money } from "../../lib/money";
import { Glass, Info, Row, Screen, Section, Wordmark } from "../../ui";
import { useCatalog, useOwnerPricing } from "../fares";
import { BreakdownSheet } from "./BreakdownSheet";
import { formulaRows } from "./formulaRows";
import { inferAddOns, inferBasis } from "./inferBasis";
import { lineLabel, type PublicFare } from "./publicFare";
import { useSharedFare } from "./query";

type Props = {
  code?: string;
  fare?: PublicFare | null;
  onOwnQuote: (route: { from?: string; to?: string; round: boolean }) => void;
};

/** What a rider sees when a driver sends a fare: the route, the price and, if the driver chose, the breakdown. */
export function SharedFareScreen({ code, fare: inline, onOwnQuote }: Props) {
  const lookup = useSharedFare(inline ? undefined : code);
  const fare = inline ?? lookup.data;
  // A fare that doesn't say where its price came from, or what was added to it, is looked up in the price list.
  const catalog = useCatalog({ enabled: !!fare && (!fare.basis || !fare.lines?.length) });
  const basis = fare ? inferBasis(fare, catalog.data) : null;
  const parts = fare ? { ...fare, basis, lines: inferAddOns(fare, basis, catalog.data) ?? fare.lines } : null;
  const [breakdown, setBreakdown] = useState(false);
  useOwnerPricing();
  const { quoteButton } = usePricing();
  return (
    <Screen
      title={<Wordmark />}
      trailing={fare ? (
        <button type="button" onClick={() => setBreakdown(true)} aria-label="Price breakdown" data-glass-host="" className="glass grid size-tap place-items-center rounded-full text-tint">
          <Glass />
          <Info className="size-6" />
        </button>
      ) : undefined}
    >
      {fare ? (
        <>
          <FareCard fare={fare} />
          {quoteButton ? (
            <Section>
              <Row label="Get your own quote" tint onClick={() => onOwnQuote(ownQuoteRoute(fare))} />
            </Section>
          ) : null}
        </>
      ) : lookup.isError || (!code && !inline) ? (
        <Section footer={lookup.error?.message ?? "This fare link isn’t complete."}>
          <Row label="Fare not found" />
          <Row label="Get a quote" tint onClick={() => onOwnQuote({ round: false })} />
        </Section>
      ) : (
        <p className="px-4 text-subhead text-label-2" role="status">Loading fare…</p>
      )}
      {parts ? <BreakdownSheet fare={parts} open={breakdown} onClose={() => setBreakdown(false)} /> : null}
    </Screen>
  );
}

const BASE_LABELS = new Set(["Base fare", "Zone fare", "List price"]);

function FareCard({ fare }: { fare: PublicFare }) {
  const listed = fare.showLines === false ? [] : (fare.lines ?? []).filter(line => line.label !== "List price");
  // A calculated price the driver shares with its formula: the formula's parts stand in for the base fare.
  const formula = fare.showFormula && fare.showLines !== false ? formulaRows(fare.basis, !!fare.round) : null;
  const lines = formula ? [...formula, ...listed.filter(line => !BASE_LABELS.has(line.label))] : listed;
  return (
    <section className="mb-6 rounded-card bg-surface px-5 pt-5 pb-4" aria-label="Price">
      {fare.from || fare.to ? (
        <dl className="mb-3 grid gap-1 text-subhead">
          {fare.from ? <div className="flex gap-2"><dt className="w-10 text-label-2">From</dt><dd>{fare.from}</dd></div> : null}
          {fare.to ? <div className="flex gap-2"><dt className="w-10 text-label-2">To</dt><dd>{fare.to}</dd></div> : null}
        </dl>
      ) : null}
      <p className="font-rounded text-[3.5rem] leading-none font-bold tracking-tight tabular-nums">{fare.amount}</p>
      <p className="mt-1.5 text-subhead font-medium text-label-2">{fare.round ? "Round trip" : "One way"}</p>
      {lines.length > 1 ? (
        <dl className="mt-4 border-t border-separator/60 pt-3 text-subhead" aria-label="Price breakdown">
          {lines.map((line, index) => (
            <div key={index} className="flex justify-between gap-3 py-0.5">
              <dt className="text-label-2">{lineLabel(line.label)}</dt>
              <dd className="tabular-nums">{(line.amount < 0 ? "−" : "") + money(Math.abs(line.amount))}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {fare.vehicle?.photo || fare.vehicle?.name ? (
        <figure className="mt-4">
          {fare.vehicle.photo ? <img src={fare.vehicle.photo} alt="" className="w-full rounded-xl object-cover" /> : null}
          {fare.vehicle.name ? <figcaption className="mt-1.5 text-footnote text-label-2">{fare.vehicle.name}</figcaption> : null}
        </figure>
      ) : null}
    </section>
  );
}

/** Zone fares are sent as "Flatbush zone fare · row × col", which isn't a stop; those start from the base. */
export function ownQuoteRoute(fare: PublicFare): { from?: string; to?: string; round: boolean } {
  const zone = !!fare.to?.includes(" · ");
  return { from: fare.from ?? undefined, to: zone ? undefined : (fare.to ?? undefined), round: !zone && !!fare.round };
}
