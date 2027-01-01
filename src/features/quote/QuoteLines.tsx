import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { cleanMoney, cleanNumber, Close, PullDown } from "../../ui";
import type { PartEdits, PriceParts } from "../fares";
import type { QuoteLine } from "../pricing";

type AreaMenu<T extends string> = { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void };

type Props<T extends string> = {
  /** What the price is called, on the one line that stands for it when it has no parts: "My price", "Your rate". */
  name: string | null;
  /** The quote's lines, the price's own first. */
  lines: QuoteLine[];
  /** A calculated price's parts, each typed over in place. */
  parts: PriceParts | null;
  onParts: (change: PartEdits) => void;
  /** The area whose rates a Borough Park trip takes, picked beside Base. */
  area: AreaMenu<T> | null;
  /** The tolls one way and both ways, where the drive back has its own. */
  tolls: { both: boolean; typed: boolean; oneWay: number; bothWays: number; onChange: (both: boolean) => void } | null;
  /** The larger-vehicle line: typed over, taken off, and added back. */
  van: { label: string; on: boolean; onAmount: (value: number | undefined) => void; onToggle: (on: boolean) => void } | null;
};

/** What makes up the price, flat, a line for each part; a number with dots under it can be typed over. */
export function QuoteLines<T extends string>({ name, lines, parts, onParts, area, tolls, van }: Props<T>) {
  const [first, ...rest] = lines;
  const vanLine = van?.on ? rest.find(line => line.label === van.label) : undefined;
  const others = rest.filter(line => line !== vanLine);
  if (!parts && !name && !van) return null;
  const areaMenu = area ? <PullDown label="Area" title={area.options.find(option => option.value === area.value)?.label ?? ""} value={area.value} options={area.options} onChange={area.onChange} /> : null;
  return (
    <dl className="mt-3.5 border-t border-separator/60 pt-1.5 text-subhead">
      {parts ? (
        <>
          {parts.city ? (areaMenu ? <Line label="Base" menu={areaMenu} amount={0} /> : null) : (
            <Line label="Base" menu={areaMenu}><EditNumber name="Base" prefix="$" value={parts.base} onChange={base => onParts({ base })} /></Line>
          )}
          <Line label="Miles" amount={parts.milesAmount}>
            <EditNumber name="Miles" suffix=" mi" quiet value={parts.miles} onChange={miles => onParts({ miles })} />
            <span className="text-label-2">×</span>
            <EditNumber name="Per mile" prefix="$" quiet value={parts.perMile} onChange={perMile => onParts({ perMile })} />
          </Line>
          {parts.city ? (
            <Line label="Time" amount={parts.minutesAmount}>
              <EditNumber name="Minutes" suffix=" min" quiet value={parts.minutes} onChange={minutes => onParts({ minutes })} />
              <span className="text-label-2">×</span>
              <EditNumber name="Per minute" prefix="$" quiet value={parts.perMinute} onChange={perMinute => onParts({ perMinute })} />
            </Line>
          ) : null}
          {parts.tollsIncluded ? <Line label="Tolls"><span className="text-label-2">Included</span></Line> : (
            <Line label="Tolls" menu={tolls ? (
              <PullDown label="Tolls" title={tolls.both ? "Both ways" : "One way"} value={tolls.typed ? "typed" : tolls.both ? "both" : "one"}
                options={[{ value: "one", label: "One way", detail: money(tolls.oneWay) }, { value: "both", label: "Both ways", detail: money(tolls.bothWays) }]}
                onChange={choice => tolls.onChange(choice === "both")} />
            ) : null}>
              <EditNumber name="Tolls" prefix="$" value={parts.tolls} onChange={amount => onParts({ tolls: amount })} />
            </Line>
          )}
          {parts.back !== 0 ? <Line label="Return" amount={parts.back} /> : null}
        </>
      ) : name && first ? <Line label={name} amount={first.amount} /> : null}
      {van && vanLine ? (
        <Line label={van.label} end={
          <button type="button" aria-label={"Remove " + van.label} onClick={() => van.onToggle(false)} className="-mr-2 grid size-tap shrink-0 place-items-center text-label-2">
            <span className="grid size-7 place-items-center rounded-full bg-fill"><Close className="size-3.5" /></span>
          </button>
        }>
          <EditNumber name={van.label} prefix="$" value={vanLine.amount} onChange={van.onAmount} />
        </Line>
      ) : van ? (
        <button type="button" onClick={() => van.onToggle(true)} className="flex min-h-tap w-full items-center text-left text-tint">Add {van.label}</button>
      ) : null}
      {parts && parts.rounding !== 0 ? <Line label="Rounding" amount={parts.rounding} quiet /> : null}
      {others.map((line, index) => <Line key={index} label={line.label} amount={line.amount} />)}
    </dl>
  );
}

const signed = (amount: number) => (amount < 0 ? "−" : "") + money(Math.abs(amount));

function Line({ label, menu, children, amount, end, quiet = false }: {
  label: string;
  /** A drop-down beside the label. */
  menu?: ReactNode;
  /** The line's numbers to type over, ahead of its amount. */
  children?: ReactNode;
  amount?: number;
  end?: ReactNode;
  quiet?: boolean;
}) {
  // In a sum (miles × a rate) the label and what it comes to stay put, and numbers too wide between them scroll sideways.
  const sum = children != null && amount != null;
  return (
    <div className="flex min-h-tap items-center gap-1">
      <dt className={"text-label-2 " + (sum ? "shrink-0" : "min-w-0 wrap-anywhere")}>{label}</dt>
      {menu ? <div className="shrink-0 text-tint">{menu}</div> : null}
      <dd className={"ml-auto flex items-center gap-1 pl-2 tabular-nums " + (sum ? "min-w-0" : "shrink-0")}>
        {sum ? (
          <span className="-mr-1 flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain px-2 whitespace-nowrap [scrollbar-width:none] [&>*]:shrink-0">{children}</span>
        ) : children}
        {amount != null ? <span className={"min-w-15 shrink-0 text-right" + (sum ? " ml-2" : "") + (quiet ? " text-label-2" : "")}>{signed(amount)}</span> : null}
      </dd>
      {end}
    </div>
  );
}

/**
 * A number in a line, with dots under it as the big price has: a tap turns it into the number to type, in place, and
 * the price follows as it's typed. Left empty, it goes back to what it was.
 */
function EditNumber({ name, value, onChange, prefix = "", suffix = "", quiet = false }: {
  name: string; value: number; onChange: (value: number | undefined) => void; prefix?: string; suffix?: string; quiet?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = prefix ? money(value) : String(Math.round(value * 1000) / 1000);
  if (text != null) {
    return (
      <label className="-my-1 -mr-1.5 flex items-center rounded-lg bg-surface px-1.5 py-1 text-callout ring-[1.5px] ring-tint">
        {prefix ? <span aria-hidden="true">{prefix}</span> : null}
        {/* 16 px at least, or an iPhone zooms the page in on the field. */}
        <input
          aria-label={name}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          autoFocus
          onFocus={event => event.currentTarget.select()}
          value={text}
          onChange={event => {
            const next = prefix ? cleanMoney(event.target.value) : cleanNumber(event.target.value);
            setText(next);
            onChange(next === "" || next === "." ? undefined : parseFloat(next));
          }}
          onBlur={() => setText(null)}
          onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
          style={{ width: Math.max(1, text.length) + 0.5 + "ch", fontSize: "max(1rem, 16px)" }}
          className="bg-transparent caret-tint tabular-nums outline-none"
        />
        {suffix ? <span className="whitespace-pre text-label-2" aria-hidden="true">{suffix}</span> : null}
      </label>
    );
  }
  return (
    <button type="button" aria-label={name + " " + shown + suffix + ", change it"} onClick={() => setText(String(Math.round(value * 1000) / 1000))}
      className={"min-h-tap whitespace-nowrap underline decoration-label-3 decoration-dotted decoration-2 underline-offset-[0.25em]" + (quiet ? " text-label-2" : "")}>
      {shown}{suffix}
    </button>
  );
}
