import { money } from "../../lib/money";
import { round2, type CalcResult } from "../pricing";

/** What a price leaves the driver, as one bar: their take-home, then the car, gas and tolls that come out of it. */
export function TakeHomeBar({ trip }: { trip: CalcResult }) {
  const parts = [
    { label: "Take-home", color: "bg-green", amount: trip.takeHome, shown: money(trip.takeHome) },
    ...[
      { label: "Car", color: "bg-indigo", amount: trip.recovery },
      { label: "Gas", color: "bg-orange", amount: trip.fuelCost },
      { label: trip.parking > 0 ? "Tolls, parking" : "Tolls", color: "bg-teal", amount: round2(trip.tollsParking + trip.returnTolls) },
    ].filter(part => part.amount > 0).map(part => ({ ...part, shown: "−" + money(part.amount) })),
  ];
  return (
    <div role="group" aria-label="Take-home">
      <div className="mt-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        {parts.map(part => part.amount > 0 ? <span key={part.label} className={part.color} style={{ flexGrow: part.amount }} /> : null)}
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
