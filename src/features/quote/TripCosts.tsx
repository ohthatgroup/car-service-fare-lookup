import { money } from "../../lib/money";
import { round2, type CalcResult } from "../pricing";
import { hoursLabel } from "../../lib/time";

/** What a price leaves the owner: gas, car recovery (when it counts by the hour) and any tolls taken off, over the time the trip takes. */
export function TripCosts({ trip }: { trip: CalcResult }) {
  const tolls = round2(trip.tollsParking + trip.returnTolls);
  const rows: [string, string][] = [
    ["Gas", "−" + money(trip.fuelCost)],
    ...(trip.recovery > 0 ? [["Car recovery", "−" + money(trip.recovery)] as [string, string]] : []),
    ...(tolls > 0 ? [["Tolls and parking", "−" + money(tolls)] as [string, string]] : []),
    ["Time", hoursLabel(trip.totalHours)],
  ];
  return (
    <dl className="mt-4 border-t border-separator/60 pt-3 text-subhead" aria-label="Per hour">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-0.5">
          <dt className="text-label-2">{label}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-3 border-t border-separator/60 pt-2 text-headline font-semibold">
        <dt>Per hour</dt>
        <dd className="tabular-nums">{trip.effectivePerHour != null ? money(trip.effectivePerHour) : "—"}</dd>
      </div>
    </dl>
  );
}
