import type { ReactNode } from "react";
import { money } from "../../lib/money";
import type { QuoteLine } from "../pricing";

/** The number the driver reads out or sends: large, rounded, tabular figures. */
export function PriceHero({ amount, caption, route, lines, footnote }: {
  amount: string; caption: string; route: ReactNode; lines?: QuoteLine[]; footnote?: ReactNode;
}) {
  const breakdown = (lines ?? []).filter(line => line.label !== "List price");
  return (
    <section className="mb-6 rounded-card bg-surface px-5 pt-5 pb-4" aria-label="Price">
      <p className="text-subhead text-label-2">{route}</p>
      <p className="mt-1 font-rounded text-[3.5rem] leading-none font-bold tracking-tight tabular-nums" aria-live="polite">{amount}</p>
      <p className="mt-1.5 text-subhead font-medium text-label-2">{caption}</p>
      {breakdown.length > 1 ? (
        <dl className="mt-4 border-t border-separator/60 pt-3 text-subhead">
          {breakdown.map(line => (
            <div key={line.label} className="flex justify-between gap-3 py-0.5">
              <dt className="text-label-2">{line.label}</dt>
              <dd className="tabular-nums">{money(line.amount)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {footnote ? <p className="mt-3 text-footnote text-label-2">{footnote}</p> : null}
    </section>
  );
}
