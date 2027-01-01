import { money } from "../../lib/money";
import { round2, type CalcResult } from "../pricing";

/** The least to charge, by its name; red when the price is under it. A tap opens the miles and time it comes from. */
export function MinimumButton({ amount, low = false, onOpen }: { amount: number | null; low?: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={amount == null ? "Minimum, Set" : "Minimum " + money(amount) + (low ? ", more than this price" : "")}
      // The words are small; the tap reaches 44 pt, mostly down over the bar, which takes none.
      className={"relative h-6 text-footnote whitespace-nowrap tabular-nums after:absolute after:inset-x-0 after:-top-1 after:-bottom-4 " + (low ? "text-red" : "text-label-2")}>
      Minimum{" "}
      <span className={"font-semibold " + (amount == null ? "text-tint" : "underline decoration-label-3 decoration-dotted decoration-2 underline-offset-[0.25em] " + (low ? "" : "text-label"))}>
        {amount == null ? "Set" : money(amount)}
      </span>
    </button>
  );
}

/**
 * What a price leaves the driver, as one bar as long as the price: their take-home, then the car, gas and tolls that
 * come out of it. A mark stands at the minimum; a price under it leaves a gap up to the mark.
 */
export function TakeHomeBar({ trip, minimum, onMinimum }: { trip: CalcResult; minimum: number; onMinimum: () => void }) {
  const parts = [
    { label: "Take-home", color: "bg-green", amount: trip.takeHome, shown: money(trip.takeHome) },
    ...[
      { label: "Car", color: "bg-indigo", amount: trip.recovery },
      { label: "Gas", color: "bg-orange", amount: trip.fuelCost },
      { label: trip.parking > 0 ? "Tolls, parking" : "Tolls", color: "bg-teal", amount: round2(trip.tollsParking + trip.returnTolls) },
    ].filter(part => part.amount > 0).map(part => ({ ...part, shown: "−" + money(part.amount) })),
  ];
  const low = trip.fare < minimum;
  const filled = parts.reduce((sum, part) => sum + Math.max(0, part.amount), 0);
  const gap = Math.max(0, minimum - filled);
  const at = low ? 1 : minimum / Math.max(filled, minimum);
  const percent = at * 100 + "%";
  return (
    <div role="group" aria-label="Take-home">
      {/* The minimum's name sits over its mark, held inside the card at either end. */}
      <div className="relative mt-2 h-6">
        <div className={"absolute w-32 " + (at > 0.8 ? "text-right" : at < 0.2 ? "text-left" : "text-center")} style={{ left: `clamp(0px, calc(${percent} - 4rem), calc(100% - 8rem))` }}>
          <MinimumButton amount={minimum} low={low} onOpen={onMinimum} />
        </div>
      </div>
      <div className="relative mt-1.5" aria-hidden="true">
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-fill">
          {parts.map(part => part.amount > 0 ? <span key={part.label} className={part.color} style={{ flexGrow: part.amount }} /> : null)}
          {low && gap > 0 ? <span className="minimum-gap" style={{ flexGrow: gap }} /> : null}
        </div>
        <span className={"absolute -inset-y-1 w-[3px] rounded-full ring-[1.5px] ring-surface " + (low ? "bg-red" : "bg-label")} style={{ left: `clamp(0px, calc(${percent} - 1.5px), calc(100% - 3px))` }} />
      </div>
      {/* One row at its full size: figures too wide for the phone scroll sideways, fading at the card's edges. */}
      <dl className="-mx-5 mt-2.5 flex justify-between gap-x-3.5 overflow-x-auto overscroll-x-contain px-5 whitespace-nowrap [scrollbar-width:none] [mask-image:linear-gradient(to_right,transparent,#000_1.25rem,#000_calc(100%-1.25rem),transparent)]">
        {parts.map(part => (
          <div key={part.label} className="shrink-0">
            <dt className="flex items-center gap-1 text-footnote text-label-2"><span className={"size-2 shrink-0 rounded-full " + part.color} />{part.label}</dt>
            <dd className="text-subhead font-semibold tabular-nums">{part.shown}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
