import type { ReactNode } from "react";
import { Row, Section } from "../../ui";
import type { FlightNow, Ride } from "./store";
import { nyTimeLabel } from "./time";

/** A ride whose flight has news to show: seen at the gate or taxiing, late, in the air, or landed. */
export function flightShows(ride: Ride): ride is Ride & { flight: string; flightNow: FlightNow } {
  const now = ride.flightNow;
  return !!ride.flight && !!now && (now.phase !== "waiting" || now.late != null);
}

type Tone = "green" | "tint" | "orange";
const BAND: Record<Tone, string> = { green: "bg-green/15 text-green", tint: "bg-tint/15 text-tint", orange: "bg-orange/15 text-orange" };

/** "7:22 PM" as the large "7:22" and its "PM". */
function Clock({ iso, words, dim }: { iso: string; words: string; dim?: boolean }) {
  const [time = "", half = ""] = nyTimeLabel(iso).split(" ");
  return (
    <p className="flex items-baseline gap-2">
      <span className={"text-[2.5rem] leading-none font-bold tabular-nums tracking-tight " + (dim ? "text-label-2" : "")}>{time}</span>
      <span className="text-callout text-label-2">{half} {words}</span>
    </p>
  );
}

function Plane({ className }: { className: string }) {
  return (
    <svg viewBox="-11 -11 22 22" aria-hidden="true" className={className}>
      <path transform="rotate(90)" fill="currentColor" d="M0 -10 L2 -3 L10 2 L10 4 L2 1 L1.5 7 L4 9 L4 10.5 L0 9.5 L-4 10.5 L-4 9 L-1.5 7 L-2 1 L-10 4 L-10 2 L-2 -3 Z" />
    </svg>
  );
}

/** The flight's band, its time large, and under them the ride's own row, as on Routes. */
export function FlightCard({ ride, header, label, subtitle, detail, onOpen }: {
  ride: Ride & { flight: string; flightNow: FlightNow }; header?: ReactNode; label: string; subtitle?: string; detail?: string; onOpen: () => void;
}) {
  const flight = ride.flightNow;
  const late = flight.late != null && flight.phase !== "air" && flight.phase !== "landed";
  const tone: Tone = flight.phase === "air" || flight.phase === "landed" ? "green" : late ? "orange" : "tint";
  const at = flight.origin ? " " + flight.origin : "";
  const band = flight.phase === "air" ? [ride.flight + " in the air", flight.miles != null ? flight.miles + " mi out" : ""]
    : flight.phase === "landed" ? [ride.flight + " landed", flight.airportName]
    : flight.phase === "gate" ? [ride.flight + " at the gate" + (at ? " in" + at : ""), late ? flight.late + " min late" : "On time"]
    : flight.phase === "taxi" ? [ride.flight + " taxiing" + (at ? " at" + at : ""), late ? flight.late + " min late" : "On time"]
    : [ride.flight + " not up yet", late ? flight.late + " min late" : ""];
  const progress = flight.phase === "air" && flight.miles != null && flight.totalMiles ? Math.min(1, Math.max(0.04, 1 - flight.miles / flight.totalMiles)) : null;
  return (
    <Section header={header}>
      <div>
        <div className={"flex items-center justify-between gap-3 px-4 py-2.5 text-subhead font-semibold " + BAND[tone]}>
          <span className="min-w-0 wrap-anywhere">{band[0]}</span>
          <span className="shrink-0 tabular-nums">{band[1]}</span>
        </div>
        <div className="px-4 pt-2 pb-3">
          {flight.phase === "air" && flight.eta ? <Clock iso={flight.eta} words="lands" />
            : flight.phase === "landed" && flight.landedAt ? <Clock iso={flight.landedAt} words="landed" />
            : ride.flightDepartsAt ? <Clock iso={ride.flightDepartsAt} words="due out" dim={late} /> : null}
          {progress != null ? (
            <div className="mt-3">
              <div className="relative h-1 rounded-full bg-fill">
                <div className="h-1 rounded-full bg-green" style={{ width: progress * 100 + "%" }} />
                <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: progress * 100 + "%" }}><Plane className="block size-5 text-green" /></span>
              </div>
              <div className="mt-2 flex justify-between text-footnote font-semibold text-label-2">
                <span>{flight.origin ?? ""}</span><span>{flight.airport}</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <Row label={label} subtitle={subtitle ? <span className={flight.phase === "air" ? "font-semibold text-green" : ""}>{subtitle}</span> : undefined} detail={detail} onClick={onOpen} />
    </Section>
  );
}

/** The FAA's strips for the day's flights: flights held for the airport, or late leaving where they start. */
export function flightStrips(rides: readonly Ride[]): { label: string; detail: string }[] {
  const seen = new Map<string, { label: string; detail: string }>();
  for (const ride of rides) {
    if (!ride.flight || !ride.flightNow || ride.flightNow.phase === "landed") continue;
    for (const strip of [ride.flightNow.hold, ride.flightNow.originDelay]) if (strip) seen.set(strip.label, strip);
  }
  return [...seen.values()];
}

export function FlightStrip({ strip }: { strip: { label: string; detail: string } }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3 rounded-card bg-orange/15 px-4 py-3 font-semibold text-orange">
      <span className="min-w-0 wrap-anywhere">{strip.label}</span>
      <span className="shrink-0 tabular-nums">{strip.detail}</span>
    </div>
  );
}
