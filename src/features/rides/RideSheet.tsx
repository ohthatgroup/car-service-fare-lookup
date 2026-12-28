import { useId, useState } from "react";
import { money } from "../../lib/money";
import { cleanMoney, MoneyField, PickerRow, Row, Section, Sheet, SuggestField, SwitchRow, WrapInput } from "../../ui";
import { useGoogleKey } from "../fares";
import { customerNames, jobEntry, matchingCustomers, savedCustomer, startPlace, useLedger, useOutbox, workDay } from "../ledger";
import { leadLabel, minuteOptions } from "./alertTimes";
import { FlightSheet, type FlightDraft } from "./FlightSheet";
import type { Ride, RideInput } from "./store";
import { driveLabel, leaveLabel, nyClock, nyDate, nyInstant, nyTimeLabel } from "./time";
import type { useRides } from "./useRides";

type Rides = ReturnType<typeof useRides>;

function PlaceField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-h-tap items-center gap-3 px-4 py-2">
      <label htmlFor={id} className="shrink-0 text-label-2 tabular-nums">{label}</label>
      <WrapInput id={id} autoComplete="off" autoCapitalize="words" maxLength={200} placeholder="Address" value={value} onChange={onChange} className="min-w-0 flex-1 text-right" />
    </div>
  );
}

/**
 * A ride: the day, when to reach the first stop, the start, the stops in order and the end, and who it's for.
 * A new or changed ride saves; an unchanged one is marked done, and becomes a job on Dashboard.
 */
export function RideSheet({ open, ride, rides, onClose }: { open: boolean; ride: Ride | null; rides: Rides; onClose: () => void }) {
  const ledger = useLedger();
  const outbox = useOutbox();
  const today = workDay();
  const names = customerNames(ledger.data?.jobs ?? []);
  const [date, setDate] = useState(ride?.rideDate ?? today);
  const [time, setTime] = useState(ride?.firstStopAt ? nyClock(ride.firstStopAt) : "");
  // A new ride starts and ends at the driver's own base until they change it.
  const base = ride ? null : startPlace(ledger.data?.settings.ownPlaces)?.address ?? null;
  const [start, setStart] = useState(ride?.start ?? base ?? "");
  const [stops, setStops] = useState<string[]>(ride?.stops.length ? ride.stops : [""]);
  const [end, setEnd] = useState(ride?.end ?? base ?? "");
  const [customer, setCustomer] = useState(ride?.customer ?? "");
  const [fare, setFare] = useState(ride?.fare == null ? "" : String(ride.fare));
  const [paid, setPaid] = useState(true);
  const [flight, setFlight] = useState<FlightDraft | null>(ride?.flight
    ? { flight: ride.flight, date: ride.flightDepartsAt ? nyDate(ride.flightDepartsAt) : ride.rideDate, time: ride.flightDepartsAt ? nyClock(ride.flightDepartsAt) : "" }
    : null);
  const [flightSheet, setFlightSheet] = useState(false);
  const departsAt = flight?.time ? nyInstant(flight.date, flight.time) : null;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const google = useGoogleKey();
  const [traffic, setTraffic] = useState<"busy" | { good: boolean; text: string } | null>(null);
  // The ride as saved now: Check traffic changes its leave time while the sheet is open.
  const timed = (ride && rides.rides.find(item => item.id === ride.id)) ?? ride;
  // This ride's own alert, else the one every ride gets.
  const lead = ledger.data?.settings.alertLeadMinutes ?? 0;
  const alert = timed?.alertMinutes ?? lead;
  const checkTraffic = () => {
    if (!ride) return;
    setTraffic("busy");
    rides.checkTraffic(ride.id).then(
      () => setTraffic({ good: true, text: "Traffic counted" }),
      (error: unknown) => setTraffic({ good: false, text: error instanceof Error ? error.message : "Didn’t work" }),
    );
  };
  const dateId = useId();
  const timeId = useId();

  const input = (): RideInput | null => {
    if (!start.trim()) return setProblem("Enter the start."), null;
    if (!end.trim()) return setProblem("Enter the end."), null;
    const amount = fare === "" ? null : parseFloat(fare);
    return {
      rideDate: date, firstStopAt: time ? nyInstant(date, time) : null, start: start.trim(),
      stops: stops.map(stop => stop.trim()).filter(Boolean), end: end.trim(),
      customer: savedCustomer(names, customer), fare: amount != null && amount >= 0 ? amount : null,
      flight: flight?.flight ?? null, flightDepartsAt: departsAt,
    };
  };
  // What's in the sheet, to tell an unchanged ride (Done) from a changed one (Save).
  const now = JSON.stringify([date, time, start.trim(), stops.map(stop => stop.trim()).filter(Boolean), end.trim(), customer.trim(), fare === "" ? null : parseFloat(fare),
    flight?.flight ?? null, departsAt]);
  const was = ride ? JSON.stringify([ride.rideDate, ride.firstStopAt ? nyClock(ride.firstStopAt) : "", ride.start, ride.stops, ride.end, ride.customer ?? "", ride.fare,
    ride.flight, ride.flightDepartsAt ? new Date(ride.flightDepartsAt).toISOString() : null]) : null;
  const changed = was !== now;

  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    work().then(onClose, (error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save.")).finally(() => setBusy(false));
  };
  const save = () => {
    const next = input();
    if (next) run(() => (ride ? rides.change(ride.id, next) : rides.add(next)));
  };
  const done = () => {
    if (!ride) return;
    if (ride.fare == null) return setProblem("Enter the fare.");
    if (!ledger.userId) return setProblem("Sign in again to log jobs.");
    const userId = ledger.userId;
    const fareValue = ride.fare;
    const jobId = crypto.randomUUID();
    run(async () => {
      outbox.add(jobEntry({
        userId, pickup: ride.start, destination: ride.end, fare: fareValue, date: ride.rideDate <= today ? ride.rideDate : today,
        paid, workingMinutes: null, customer: ride.customer,
      }, ledger.data?.rentals ?? [], jobId));
      await rides.finish(ride.id, jobId);
    });
  };
  const action = !ride || changed ? { label: "Save", onClick: save } : { label: "Done", onClick: done };

  return (
    <Sheet open={open} onClose={onClose} title={ride ? "Ride" : "New ride"}
      trailing={<button type="button" disabled={busy} onClick={action.onClick} className="min-h-tap px-2 font-semibold text-tint disabled:opacity-40">{action.label}</button>}>
      <Section footer={problem ?? undefined}>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={dateId} className="flex-1">Date</label>
          <input id={dateId} type="date" value={date} onChange={event => setDate(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={timeId} className="flex-1">First stop</label>
          <input id={timeId} type="time" value={time} onChange={event => setTime(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
      </Section>
      <Section>
        <PlaceField label="Start" value={start} onChange={setStart} />
        {stops.map((stop, index) => (
          <PlaceField key={index} label={String(index + 1)} value={stop} onChange={value => setStops(list => list.map((old, at) => (at === index ? value : old)))} />
        ))}
        <Row label="Add stop" tint onClick={() => setStops(list => [...list, ""])} />
        <PlaceField label="End" value={end} onChange={setEnd} />
      </Section>
      <Section>
        <Row label="Flight" detail={flight ? flight.flight + (departsAt ? " · " + nyTimeLabel(departsAt) : "") : "None"} onClick={() => setFlightSheet(true)} />
      </Section>
      {timed && !changed && (timed.leaveAt || timed.legs || (timed.timed && timed.firstStopAt) || google.usable) ? (
        <Section>
          {timed.leaveAt || (timed.timed && timed.firstStopAt) ? <Row label="Leave" detail={leaveLabel(timed) ?? "No leave time"} /> : null}
          {timed.leaveAt ? (
            <PickerRow tint label="Alert" value={String(alert)} options={minuteOptions([-1, 0, 5, 15, 30], [alert, lead], leadLabel)}
              onChange={minutes => rides.setAlert(timed, Number(minutes)).catch((error: unknown) => setProblem(error instanceof Error ? error.message : "Couldn’t save."))} />
          ) : null}
          {timed.legs ? <Row label="Driving" detail={driveLabel(timed.legs)} /> : null}
          {timed.tolls != null ? <Row label="Tolls" detail={money(timed.tolls)} /> : null}
          {google.usable ? (
            <Row label="Traffic"
              detail={traffic === "busy" ? "Checking…"
                : traffic ? <span className={traffic.good ? "text-green" : "text-red"}>{(traffic.good ? "✓ " : "✕ ") + traffic.text}</span>
                : timed.traffic ? "Counted" : <span className="text-tint">Check</span>}
              onClick={traffic === "busy" ? undefined : checkTraffic} />
          ) : null}
        </Section>
      ) : null}
      <Section>
        <SuggestField label="Customer" value={customer} onChange={setCustomer} placeholder="None" suggest={typed => matchingCustomers(names, typed)} />
        <MoneyField label="Fare" value={fare} onChange={value => setFare(cleanMoney(value))} placeholder="None" />
        {ride && !changed ? <SwitchRow label="Paid" checked={paid} onChange={setPaid} /> : null}
      </Section>
      {ride ? <Section><Row label="Delete ride" danger onClick={() => run(() => rides.remove(ride.id))} /></Section> : null}
      {flightSheet ? (
        <FlightSheet draft={flight ?? { flight: "", date, time: "" }} onClose={() => setFlightSheet(false)}
          onDone={next => { setFlight(next); setFlightSheet(false); }} />
      ) : null}
    </Sheet>
  );
}
