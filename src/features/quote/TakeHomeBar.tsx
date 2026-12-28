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
  // Four figures too wide for one row break two and two, never three and one.
  const rows = parts.length > 3 ? [parts.slice(0, 2), parts.slice(2)] : [parts];
  return (
    <div role="group" aria-label="Take-home">
      <div className="mt-3.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        {parts.map(part => part.amount > 0 ? <span key={part.label} className={part.color} style={{ flexGrow: part.amount }} /> : null)}
      </div>
      <dl className="mt-2.5 flex flex-wrap justify-between gap-x-2 gap-y-1.5">
        {rows.map((row, index) => (
          <div key={index} className="flex grow justify-between gap-x-2">
            {row.map(part => (
              <div key={part.label}>
                <dt className="flex items-center gap-1 text-footnote text-label-2"><span className={"size-2 shrink-0 rounded-full " + part.color} />{part.label}</dt>
                <dd className="text-subhead font-semibold tabular-nums">{part.shown}</dd>
              </div>
            ))}
          </div>
        ))}
      </dl>
    </div>
  );
}
