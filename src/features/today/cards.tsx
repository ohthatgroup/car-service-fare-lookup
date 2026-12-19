// Today's figures, each kind in its own form: the result as a hero, where the fares went as a split bar,
// time as a ring against the plan, the rental as progress toward its cost, and money owed as an attention card.
import type { ReactNode } from "react";
import { money } from "../../lib/money";
import { ChevronRight } from "../../ui";
import type { Flag } from "./fixes";
import { hoursLabel } from "./format";
import type { Layer } from "./layers";

const round = (n: number) => Math.round(n * 100) / 100;

/** Why take-home is an estimate: each reason is a button to the sheet that fixes it. */
function Flags({ flags, onFix }: { flags: readonly Flag[]; onFix?: (fix: Layer) => void }) {
  if (!flags.length) return null;
  return (
    <ul className="mt-1.5 -mb-1.5 flex flex-wrap gap-x-1.5" aria-label="Estimated because">
      {flags.map(flag => (
        <li key={flag.key}>
          {flag.fix && onFix ? (
            // The pill keeps its size; the button around it is a full 44 pt tap.
            <button type="button" onClick={() => flag.fix && onFix(flag.fix)} className="inline-flex min-h-tap items-center active:opacity-70">
              <span className="inline-flex items-center gap-1 rounded-full bg-fill py-0.5 pr-2 pl-2.5 text-footnote text-tint">
                {flag.label}<ChevronRight className="size-2.5" />
              </span>
            </button>
          ) : (
            <span className="inline-flex min-h-tap items-center">
              <span className="rounded-full bg-fill px-2.5 py-0.5 text-footnote text-label-2">{flag.label}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Worked hours against the plan, as a ring. */
function Ring({ value, of, size = 56 }: { value: number; of: number | null; size?: number }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = of ? Math.min(1, value / of) : 0;
  return (
    <div className="shrink-0" style={{ width: size, height: size }} role="img" aria-label={of ? hoursLabel(value) + " of " + hoursLabel(of) : hoursLabel(value)}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-fill)" strokeWidth={stroke} />
        {share > 0 ? (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-tint)" strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${c * share} ${c}`} />
        ) : null}
      </svg>
    </div>
  );
}

const SPLIT = [
  { key: "kept", label: "Kept", color: "bg-green" },
  { key: "car", label: "Car", color: "bg-indigo" },
  { key: "costs", label: "Gas, tolls", color: "bg-orange" },
] as const;

/** Where the fares went: what was kept, the car, and gas, tolls and parking, as one bar. */
function SplitBar({ takeHome, car, costs }: { takeHome: number; car: number; costs: number }) {
  // The bar draws only what's above zero; the figures under it are the real ones, a loss included.
  const bar = { kept: Math.max(0, takeHome), car: Math.max(0, car), costs: Math.max(0, costs) };
  const shown = { kept: money(round(takeHome)), car: "−" + money(round(car)), costs: "−" + money(round(costs)) };
  const total = bar.kept + bar.car + bar.costs;
  return (
    <>
      <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        {total > 0 ? SPLIT.map(part => bar[part.key] > 0 ? <span key={part.key} className={part.color} style={{ flexGrow: bar[part.key] }} /> : null) : null}
      </div>
      <dl className="mt-2.5 grid grid-cols-3 gap-2">
        {SPLIT.map(part => (
          <div key={part.key}>
            <dt className="flex items-center gap-1.5 text-footnote text-label-2"><span className={"size-2 shrink-0 rounded-full " + part.color} />{part.label}</dt>
            <dd className="text-subhead font-semibold tabular-nums">{shown[part.key]}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** The result, then where the fares went, then time against the plan. A row under the result can lead on from it. */
export function TakeHome({ takeHome, flags, onFix, estimated = flags.length > 0, gross, costs, car, hours, planned, extra, row, time = true }: {
  takeHome: number; flags: readonly Flag[]; onFix?: (fix: Layer) => void; estimated?: boolean; costs: number; car: number; hours: number;
  planned: number | null; extra?: ReactNode; row?: ReactNode;
  /** Null where a shared report leaves the fares out. */
  gross: number | null;
  /** Whether the time card shows; a shared report may leave it out. */
  time?: boolean;
}) {
  return (
    <>
      <section className="mb-3 rounded-card bg-surface px-5 pt-5 pb-4" aria-label="Take-home">
        <p className="text-subhead text-label-2">{estimated ? "Estimated take-home" : "Take-home"}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="font-rounded text-[3rem] leading-none font-bold tracking-tight tabular-nums">{money(round(takeHome))}</span>
          {gross != null ? <span className="text-subhead text-label-2 tabular-nums">of {money(round(gross))}</span> : null}
        </p>
        <Flags flags={flags} onFix={onFix} />
        <SplitBar takeHome={takeHome} car={car} costs={costs} />
      </section>
      {row}
      {time ? <section className={(extra ? "mb-3" : "mb-7") + " flex items-center gap-4 rounded-card bg-surface px-5 py-4"} aria-label="Time">
        <Ring value={hours} of={planned} />
        <dl className="grid flex-1 grid-cols-2 gap-3">
          <div>
            <dt className="text-footnote text-label-2">Worked</dt>
            <dd className="text-headline font-semibold tabular-nums">{hoursLabel(hours)}</dd>
            {planned ? <dd className="text-footnote text-label-2 tabular-nums">of {hoursLabel(planned)}</dd> : null}
          </div>
          <div>
            <dt className="text-footnote text-label-2">Per hour</dt>
            <dd className="text-headline font-semibold tabular-nums">{hours > 0 ? money(round(takeHome / hours)) : "—"}</dd>
          </div>
        </dl>
      </section> : null}
      {extra ? <section className="mb-7 overflow-hidden rounded-card bg-surface [&>*+*]:border-t [&>*+*]:border-separator/60">{extra}</section> : null}
    </>
  );
}

/** A shared report without costs: the fares, then the time worked, each when the report shows it. */
export function FaresCard({ gross, hours, planned }: { gross: number | null; hours: number | null; planned: number | null }) {
  return (
    <>
      {gross != null ? (
        <section className="mb-3 rounded-card bg-surface px-5 pt-5 pb-5" aria-label="Fares">
          <p className="text-subhead text-label-2">Fares</p>
          <p className="mt-1 font-rounded text-[3rem] leading-none font-bold tracking-tight tabular-nums">{money(round(gross))}</p>
        </section>
      ) : null}
      {hours != null ? (
        <section className="mb-7 flex items-center gap-4 rounded-card bg-surface px-5 py-4" aria-label="Time">
          <Ring value={hours} of={planned} />
          <dl className="flex-1">
            <dt className="text-footnote text-label-2">Worked</dt>
            <dd className="text-headline font-semibold tabular-nums">{hoursLabel(hours)}</dd>
            {planned ? <dd className="text-footnote text-label-2 tabular-nums">of {hoursLabel(planned)}</dd> : null}
          </dl>
        </section>
      ) : <div className="mb-4" />}
    </>
  );
}

/** The rental as car recovery toward its cost: the car's hourly cost times hours worked, then what's been paid. */
export function RentalCard({ name, recovered, paid, total, perHour, onOpen, byDay = false }: {
  name: string; recovered: number; paid: number; total: number;
  /** The car's cost an hour, or a day when it counts by the day. */
  perHour: number; onOpen?: () => void; byDay?: boolean;
}) {
  const share = total > 0 ? Math.min(1, recovered / total) : 0;
  const body = (
    <>
      <span className="flex items-center justify-between text-footnote text-label-2">
        {name}
        {onOpen ? <ChevronRight className="size-3 text-label-3" /> : null}
      </span>
      <span className="mt-2 flex items-end justify-between gap-3">
        <span>
          <span className="block text-footnote text-label-2">{byDay ? "Car so far" : "Recovered"}</span>
          <span className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="font-rounded text-title1 font-bold tabular-nums">{money(round(recovered))}</span>
            <span className="text-subhead text-label-2 tabular-nums">of {money(round(total))}</span>
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-footnote text-label-2">{byDay ? "Car per day" : "Car per hour"}</span>
          <span className="block text-headline font-semibold tabular-nums">{money(perHour)}</span>
        </span>
      </span>
      <span className="mt-3 block h-2 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        <span className="block h-full rounded-full bg-indigo" style={{ width: share * 100 + "%" }} />
      </span>
      <span className="mt-1.5 block text-footnote text-label-2 tabular-nums">Paid {money(round(paid))}</span>
    </>
  );
  const className = "mb-7 block w-full rounded-card bg-surface px-5 py-4 text-left";
  const label = name + (byDay ? ", car so far " : ", recovered ") + money(round(recovered)) + " of " + money(round(total)) + ", paid " + money(round(paid));
  return onOpen
    ? <button type="button" aria-label={label} onClick={onOpen} className={className + " active:opacity-70"}>{body}</button>
    : <section aria-label={label} className={className}>{body}</section>;
}

/** Money still owed, set apart in orange, with what's owed on each job under it. */
/** The unpaid jobs. The total sits in the header unless an Owed figure already shows above it. */
export function CollectCard({ total, children }: { total?: number; children: ReactNode }) {
  return (
    <section className="mb-7 overflow-hidden rounded-card bg-surface" aria-label="To collect">
      <div className="flex items-baseline justify-between border-b border-separator/60 bg-orange/10 px-4 py-2.5">
        <h2 className="text-subhead font-semibold text-orange">To collect</h2>
        {total != null ? <span className="text-headline font-semibold text-orange tabular-nums">{money(round(total))}</span> : null}
      </div>
      <div className="[&>*+*]:border-t [&>*+*]:border-separator/60">{children}</div>
    </section>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card bg-surface px-4 py-3">
      <span className="block text-footnote text-label-2">{label}</span>
      <span className="mt-1 block font-rounded text-title2 font-bold tabular-nums">{value}</span>
    </div>
  );
}

/**
 * Earned (the period's fares), Paid (payments for those jobs) and Owed (what's left on them). Cash received, money that
 * came in during the period for any job, shows only when it differs from Paid.
 */
export function MoneyRow({ earned, paid, owed, cash, above = false }: { earned: number; paid: number; owed: number; cash: number; above?: boolean }) {
  // The bar draws only what's above zero; the figures under it are the real ones.
  const bar = { paid: Math.max(0, paid), owed: Math.max(0, owed) };
  return (
    <section className={(above ? "mb-3" : "mb-7") + " rounded-card bg-surface px-5 pt-5 pb-4"} aria-label="Money">
      <p className="text-subhead text-label-2">Earned</p>
      <p className="mt-1 font-rounded text-[2.25rem] leading-none font-bold tracking-tight tabular-nums">{money(round(earned))}</p>
      <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        {bar.paid > 0 ? <span className="bg-green" style={{ flexGrow: bar.paid }} /> : null}
        {bar.owed > 0 ? <span className="bg-orange" style={{ flexGrow: bar.owed }} /> : null}
      </div>
      <dl className="mt-2.5 grid grid-cols-2 gap-2">
        <div>
          <dt className="flex items-center gap-1.5 text-footnote text-label-2"><span className="size-2 shrink-0 rounded-full bg-green" />Paid</dt>
          <dd className="text-subhead font-semibold tabular-nums">{money(round(paid))}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-1.5 text-footnote text-label-2"><span className="size-2 shrink-0 rounded-full bg-orange" />Owed</dt>
          <dd className={"text-subhead font-semibold tabular-nums" + (round(owed) > 0 ? " text-orange" : "")}>{money(round(owed))}</dd>
        </div>
      </dl>
      {round(cash) !== round(paid) ? (
        <div className="mt-3 flex items-baseline justify-between border-t border-separator/60 pt-3">
          <span className="text-subhead text-label-2">Cash received</span>
          <span className="text-subhead font-semibold tabular-nums">{money(round(cash))}</span>
        </div>
      ) : null}
    </section>
  );
}

/** Paid for the period's jobs, and cash that came in, side by side (older shared reports). */
export function MoneyPair({ paid, cash }: { paid: number; cash: number }) {
  return (
    <section className="mb-7 grid grid-cols-2 gap-3" aria-label="Money in">
      <Tile label="Paid" value={money(round(paid))} />
      <Tile label="Cash received" value={money(round(cash))} />
    </section>
  );
}
