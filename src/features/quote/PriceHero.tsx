import type { ReactNode } from "react";
import { money } from "../../lib/money";
import type { QuoteLine } from "../pricing";

/**
 * The number the driver reads out or sends: large, rounded, tabular figures. For the owner, `pair` (the
 * sheet price and their rate side by side) takes the single amount's place.
 */
export function PriceHero({ amount, caption, lines, details, footnote, pair, corner }: {
  amount: string; caption: ReactNode; lines?: QuoteLine[];
  /** A small button in the top-right corner, such as the route's map. */
  corner?: ReactNode;
  /** In place of the lines: for the owner, what the price leaves per hour. */
  details?: ReactNode;
  footnote?: ReactNode; pair?: ReactNode;
}) {
  const breakdown = (lines ?? []).filter(line => line.label !== "List price");
  return (
    <section className="relative mb-6 rounded-card bg-surface px-5 pt-4 pb-4" aria-label="Price">
      {corner}
      {pair ? (
        <>
          <div className="text-subhead font-medium text-label-2">{caption}</div>
          {pair}
        </>
      ) : (
        <>
          <p className="font-rounded text-[3.5rem] leading-none font-bold tracking-tight tabular-nums" aria-live="polite">{amount}</p>
          <div className="mt-1.5 text-subhead font-medium text-label-2">{caption}</div>
        </>
      )}
      {details ?? (breakdown.length > 1 ? (
        <dl className="mt-4 border-t border-separator/60 pt-3 text-subhead">
          {breakdown.map((line, index) => (
            <div key={index} className="flex justify-between gap-3 py-0.5">
              <dt className="text-label-2">{line.label}</dt>
              <dd className="tabular-nums">{money(line.amount)}</dd>
            </div>
          ))}
        </dl>
      ) : null)}
      {footnote ? <p className="mt-3 text-footnote text-label-2">{footnote}</p> : null}
    </section>
  );
}
