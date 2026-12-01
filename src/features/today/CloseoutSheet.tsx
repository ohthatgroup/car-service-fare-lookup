import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MoreMenu, NumberField, Row, Section, Sheet } from "../../ui";
import { edits, useLedgerEdit, type Ledger } from "../ledger";
import { aximoteTotals, closeoutRow, closeoutState, compareTotals, readNote, recordedTotals, toCheck, type Comparison, type Metric, type Totals } from "./closeout";
import { fetchTrips, useAximote } from "./aximote";
import { isRecorded } from "./drives";
import { dayLabel, driveTitle, hoursLabel } from "./format";
import { route } from "./JobSheet";
import type { Open } from "./layers";

const LABEL: Record<Metric, string> = { count: "Trips", miles: "Miles", minutes: "Time" };
const UNIT: Record<Metric, string> = { count: "", miles: "mi", minutes: "min" };
const METRICS: Metric[] = ["count", "miles", "minutes"];

function show(key: Metric, value: number | null): string {
  if (value == null) return "—";
  if (key === "miles") return Math.round(value * 10) / 10 + " mi";
  if (key === "minutes") return hoursLabel(value / 60);
  return String(value);
}

/** Aximote's totals as the fields first show them: miles to a tenth and whole minutes, within the tolerances. */
function asText(key: Metric, value: number | null | undefined): string {
  if (value == null) return "";
  return String(key === "miles" ? Math.round(value * 10) / 10 : Math.round(value));
}

/**
 * The day's review, as the old app's: what still needs a fare, a time or a job, and the day's saved drives
 * against Aximote's own totals for the day. Those come from Aximote when it answers, and the driver can
 * correct them to what the car app shows (a trip the API missed, entered by hand). Close day is the one
 * action, and it's ready once nothing is left and everything matches.
 */
export function CloseoutSheet({ date, ledger, userId, onClose, onOpen }: { date: string; ledger: Ledger; userId: string; onClose: () => void; onOpen: Open }) {
  const edit = useLedgerEdit();
  const aximote = useAximote();
  const trips = useQuery({ queryKey: ["aximote", userId, date], queryFn: () => fetchTrips(date), enabled: aximote.connected, staleTime: 60_000, retry: false });
  const [typed, setTyped] = useState<Partial<Record<Metric, string>>>({});
  const state = closeoutState(date, ledger);
  const closed = state.state === "closed";
  const items = toCheck(date, ledger);
  const unsaved = trips.data?.filter(trip => !isRecorded(trip, ledger.drives)).length ?? 0;
  const saved = recordedTotals(date, ledger.drives);
  // The day's last review, then Aximote itself, then nothing: the driver types what the car app shows.
  const previous = readNote(ledger.reconciliations.find(entry => entry.business_date === date)?.notes ?? null)?.reference ?? null;
  const base: Totals | null = previous ?? (trips.data ? aximoteTotals(trips.data) : null);
  const text = (key: Metric) => typed[key] ?? asText(key, base?.[key]);
  const reference: Totals = Object.fromEntries(METRICS.map(key => [key, text(key) === "" ? null : Number(text(key))])) as Totals;
  const rows = compareTotals(saved, reference);
  const byKey = (key: Metric) => rows.find(row => row.key === key) as Comparison;
  const ready = rows.every(row => row.matches) && !items.jobs.length && !items.drives.length && !unsaved;
  const close = async () => {
    if (await edit.run(() => edits.closeDay(closeoutRow(userId, date, ledger, reference)))) onClose();
  };
  const savedDetail = (key: Metric) => <span className={byKey(key).matches ? undefined : "text-red"}>{show(key, saved[key])}</span>;
  return (
    <Sheet open onClose={onClose} title={dayLabel(date, { month: "short", day: "numeric" })} closeLabel={closed ? "Close" : "Cancel"}
      trailing={closed ? undefined : (
        <>
          <button type="button" disabled={!ready || edit.busy} onClick={() => void close()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Close day</button>
          <MoreMenu below items={[{ label: "Add a drive", onSelect: () => onOpen({ kind: "drive", drive: null, date }) }]} />
        </>
      )}>
      {closed ? (
        <Section>
          <Row label="Closed" detail={new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(state.at))} />
        </Section>
      ) : null}
      {!closed && (items.jobs.length || items.drives.length || unsaved) ? (
        <Section header="To check">
          {items.jobs.map(job => (
            <Row key={job.id} label={route(job)} subtitle={job.fare == null ? "No fare" : job.working_minutes == null ? "No working time" : "Not confirmed"} onClick={() => onOpen({ kind: "job", id: job.id })} />
          ))}
          {items.drives.map(drive => (
            <Row key={drive.id} label={driveTitle(drive)} subtitle="To match" onClick={() => onOpen({ kind: "drive", drive, date })} />
          ))}
          {unsaved ? <Row label="New drives from Aximote" detail={unsaved} onClick={() => onOpen({ kind: "drives", date })} /> : null}
        </Section>
      ) : null}
      <Section header="Aximote">
        {closed
          ? METRICS.map(key => <Row key={key} label={LABEL[key]} detail={show(key, state.reference?.[key] ?? null)} />)
          : METRICS.map(key => (
            <NumberField key={key} label={LABEL[key]} unit={UNIT[key]} placeholder="—" value={text(key)}
              onChange={value => setTyped(current => ({ ...current, [key]: value }))} />
          ))}
      </Section>
      <Section header="Saved" footer={edit.problem ?? undefined}>
        <Row label={LABEL.count} detail={savedDetail("count")} onClick={() => onOpen({ kind: "drives", date })} />
        <Row label={LABEL.miles} detail={savedDetail("miles")} />
        <Row label={LABEL.minutes} detail={savedDetail("minutes")} />
      </Section>
    </Sheet>
  );
}
