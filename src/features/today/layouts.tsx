// Two layout options for Today, for the owner to choose between. Preview builds only: /today?layout=story or
// ?layout=tiles. Each kind of figure gets its own form: the result as a hero, where the fares went as a split bar,
// time as a ring against the plan, the rental as progress toward its cost, and money owed as an attention card.
import { createContext, useContext, type ReactNode } from "react";
import { money } from "../../lib/money";
import { ChevronRight } from "../../ui";
import { hoursLabel } from "./format";

export type TodayLayout = "list" | "story" | "tiles";
export const LayoutContext = createContext<TodayLayout>("list");
export const useLayout = () => useContext(LayoutContext);

/** The layout the address asks for, in preview builds; production always shows the list. */
export function layoutFromAddress(): TodayLayout {
  if (!__DESIGN_LAB__ || typeof location === "undefined") return "list";
  // Kept for the visit, so moving between periods keeps the layout being looked at.
  let value = new URLSearchParams(location.search).get("layout");
  try {
    if (value) sessionStorage.setItem("fl_today_layout", value);
    else value = sessionStorage.getItem("fl_today_layout");
  } catch { /* private browsing */ }
  return value === "story" || value === "tiles" ? value : "list";
}

const round = (n: number) => Math.round(n * 100) / 100;

export type HeroProps = {
  takeHome: number; note: string | null; gross: number; costs: number; car: number; carDetail?: string;
  hours: number; planned: number | null; extra?: ReactNode;
};

function Pills({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Estimated because">
      {note.split(" · ").map(part => <li key={part} className="rounded-full bg-fill px-2.5 py-0.5 text-footnote text-label-2">{part}</li>)}
    </ul>
  );
}

/** A ring of worked hours against the plan. */
function Ring({ value, of, size = 56, children }: { value: number; of: number | null; size?: number; children?: ReactNode }) {
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = of ? Math.min(1, value / of) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={of ? hoursLabel(value) + " of " + hoursLabel(of) : hoursLabel(value)}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-fill)" strokeWidth={stroke} />
        {share > 0 ? (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-tint)" strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${c * share} ${c}`} />
        ) : null}
      </svg>
      {children ? <div className="absolute inset-0 grid place-items-center">{children}</div> : null}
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
  const parts = { kept: Math.max(0, takeHome), car: Math.max(0, car), costs: Math.max(0, costs) };
  const total = parts.kept + parts.car + parts.costs;
  return (
    <>
      <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        {total > 0 ? SPLIT.map(part => parts[part.key] > 0 ? <span key={part.key} className={part.color} style={{ flexGrow: parts[part.key] }} /> : null) : null}
      </div>
      <dl className="mt-2.5 grid grid-cols-3 gap-2">
        {SPLIT.map(part => (
          <div key={part.key}>
            <dt className="flex items-center gap-1.5 text-footnote text-label-2"><span className={"size-2 shrink-0 rounded-full " + part.color} />{part.label}</dt>
            <dd className="text-subhead font-semibold tabular-nums">{(part.key === "kept" ? "" : "−") + money(round(parts[part.key]))}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** Option 1, Story: the result, then where the fares went, then time, each in its own form. */
export function StoryHero({ takeHome, note, gross, costs, car, hours, planned, extra }: HeroProps) {
  return (
    <>
      <section className="mb-3 rounded-card bg-surface px-5 pt-5 pb-4" aria-label="Take-home">
        <p className="text-subhead text-label-2">{note ? "Estimated take-home" : "Take-home"}</p>
        <p className="mt-1 flex items-baseline gap-2">
          <span className="font-rounded text-[3rem] leading-none font-bold tracking-tight tabular-nums">{money(round(takeHome))}</span>
          <span className="text-subhead text-label-2 tabular-nums">of {money(round(gross))}</span>
        </p>
        <Pills note={note} />
        <SplitBar takeHome={takeHome} car={car} costs={costs} />
      </section>
      <section className="mb-7 flex items-center gap-4 rounded-card bg-surface px-5 py-4" aria-label="Time">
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
      </section>
      {extra ? <section className="mb-7 overflow-hidden rounded-card bg-surface">{extra}</section> : null}
    </>
  );
}

function Tile({ label, value, sub, tone, children, onClick, wide }: {
  label: string; value?: ReactNode; sub?: ReactNode; tone?: "green" | "orange" | "red"; children?: ReactNode; onClick?: () => void; wide?: boolean;
}) {
  const color = tone === "green" ? "text-green" : tone === "orange" ? "text-orange" : tone === "red" ? "text-red" : "";
  const body = (
    <>
      <span className="flex items-center justify-between text-footnote text-label-2">
        {label}
        {onClick ? <ChevronRight className="size-3 text-label-3" /> : null}
      </span>
      {value != null ? <span className={"mt-1 block font-rounded text-title2 font-bold tabular-nums " + color}>{value}</span> : null}
      {sub ? <span className="block text-footnote text-label-2 tabular-nums">{sub}</span> : null}
      {children}
    </>
  );
  const className = "block rounded-card bg-surface px-4 py-3 text-left" + (wide ? " col-span-2" : "");
  return onClick ? <button type="button" onClick={onClick} className={className + " active:opacity-70"}>{body}</button> : <div className={className}>{body}</div>;
}

/** Option 2, Tiles: a smaller result, then one tile for each kind of figure. */
export function TilesHero({ takeHome, note, gross, costs, car, hours, planned, extra }: HeroProps) {
  return (
    <>
      <section className="mb-3 rounded-card bg-surface px-5 pt-4 pb-4" aria-label="Take-home">
        <p className="text-subhead text-label-2">{note ? "Estimated take-home" : "Take-home"}</p>
        <p className="mt-1 flex items-baseline justify-between gap-2">
          <span className="font-rounded text-[2.5rem] leading-none font-bold tracking-tight tabular-nums">{money(round(takeHome))}</span>
          <span className="text-headline font-semibold tabular-nums">{hours > 0 ? money(round(takeHome / hours)) + " an hour" : ""}</span>
        </p>
        <Pills note={note} />
      </section>
      <div className="mb-7 grid grid-cols-2 gap-3">
        <Tile label="Fares" value={"+" + money(round(gross))} tone="green" />
        <Tile label="Costs" value={"−" + money(round(costs + car))} tone="orange" sub={"Car " + money(round(car))} />
        <Tile label="Worked" wide>
          <span className="mt-1 flex items-center gap-3">
            <Ring value={hours} of={planned} size={44} />
            <span>
              <span className="block font-rounded text-title2 font-bold tabular-nums">{hoursLabel(hours)}</span>
              {planned ? <span className="block text-footnote text-label-2 tabular-nums">of {hoursLabel(planned)}</span> : null}
            </span>
          </span>
        </Tile>
      </div>
      {extra ? <section className="mb-7 overflow-hidden rounded-card bg-surface">{extra}</section> : null}
    </>
  );
}

/** The rental as car recovery toward its cost: the car's hourly cost times hours worked, then what's been paid. */
export function RentalProgress({ name, recovered, paid, total, perHour, onOpen, tiles }: {
  name: string; recovered: number; paid: number; total: number; perHour: number; onOpen?: () => void; tiles: boolean;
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
          <span className="block text-footnote text-label-2">Recovered</span>
          <span className="flex items-baseline gap-1.5">
            <span className={"font-rounded font-bold tabular-nums " + (tiles ? "text-title2" : "text-title1")}>{money(round(recovered))}</span>
            <span className="text-subhead text-label-2 tabular-nums">of {money(round(total))}</span>
          </span>
        </span>
        <span className="text-right">
          <span className="block text-footnote text-label-2">Car per hour</span>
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
  return onOpen
    ? <button type="button" aria-label={name + ", recovered " + money(round(recovered)) + " of " + money(round(total)) + ", paid " + money(round(paid))} onClick={onOpen} className={className + " active:opacity-70"}>{body}</button>
    : <section className={className}>{body}</section>;
}

/** Money still owed, set apart in orange. */
export function CollectCard({ total, children }: { total: number; children: ReactNode }) {
  return (
    <section className="mb-7 overflow-hidden rounded-card bg-surface" aria-label="To collect">
      <div className="flex items-baseline justify-between border-b border-separator/60 bg-orange/10 px-4 py-2.5">
        <span className="text-subhead font-semibold text-orange">To collect</span>
        <span className="text-headline font-semibold text-orange tabular-nums">{money(round(total))}</span>
      </div>
      <div className="[&>*+*]:border-t [&>*+*]:border-separator/60">{children}</div>
    </section>
  );
}

/** Paid for the period's jobs, and cash that came in, side by side. */
export function MoneyPair({ paid, cash }: { paid: number; cash: number }) {
  return (
    <div className="mb-7 grid grid-cols-2 gap-3">
      <Tile label="Paid" value={money(round(paid))} />
      <Tile label="Cash received" value={money(round(cash))} />
    </div>
  );
}
