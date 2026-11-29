import { useQuery } from "@tanstack/react-query";
import { Row, Section, Sheet } from "../../ui";
import { edits, useLedgerEdit, type Ledger } from "../ledger";
import { aximoteTotals, closeoutRow, closeoutState, compareTotals, recordedTotals, toCheck, type Comparison } from "./closeout";
import { driveTitle } from "./DriveEditSheet";
import { fetchTrips } from "./DrivesSheet";
import { isRecorded } from "./drives";
import { dayLabel, hoursLabel } from "./format";
import { route } from "./JobSheet";
import type { Open } from "./layers";

const LABEL: Record<Comparison["key"], string> = { count: "Trips", miles: "Miles", minutes: "Time" };

function show(key: Comparison["key"], value: number | null): string {
  if (value == null) return "—";
  if (key === "miles") return Math.round(value * 10) / 10 + " mi";
  if (key === "minutes") return hoursLabel(value / 60);
  return String(value);
}

/** "18.4 mi", or "15.4 of 18.4 mi" when the day's drives fall short of Aximote's. */
function compared(row: Comparison): string {
  if (row.matches || row.expected == null) return show(row.key, row.recorded);
  return show(row.key, row.recorded) + " of " + show(row.key, row.expected);
}

/**
 * The day's review: what still needs a fare, a time or a job, and the day's drives against Aximote's own totals.
 * Close day is the one action, and it's ready once nothing is left and everything matches.
 */
export function CloseoutSheet({ date, ledger, userId, onClose, onOpen }: { date: string; ledger: Ledger; userId: string; onClose: () => void; onOpen: Open }) {
  const edit = useLedgerEdit();
  const trips = useQuery({ queryKey: ["aximote", date], queryFn: () => fetchTrips(date), staleTime: 60_000, retry: false });
  const state = closeoutState(date, ledger);
  const items = toCheck(date, ledger);
  const unsaved = trips.data?.filter(trip => !isRecorded(trip, ledger.drives)).length ?? 0;
  const reference = trips.data ? aximoteTotals(trips.data) : null;
  const rows = reference ? compareTotals(recordedTotals(date, ledger.drives), reference) : null;
  const ready = !!rows && rows.every(row => row.matches) && !items.jobs.length && !items.drives.length && !unsaved;
  const close = async () => {
    if (!reference) return;
    if (await edit.run(() => edits.closeDay(closeoutRow(userId, date, ledger, reference)))) onClose();
  };
  const closed = state.state === "closed";
  return (
    <Sheet open onClose={onClose} title={closed ? dayLabel(date) : "Close out " + dayLabel(date, { month: "short", day: "numeric" })} closeLabel={closed ? "Close" : "Cancel"}
      trailing={closed ? undefined : (
        <button type="button" disabled={!ready || edit.busy} onClick={() => void close()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Close day</button>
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
      <Section header="Aximote" footer={edit.problem ?? (trips.isError ? trips.error.message : undefined)}>
        {rows ? rows.map(row => (
          <Row key={row.key} label={LABEL[row.key]} detail={<span className={row.matches ? undefined : "text-red"}>{compared(row)}</span>} />
        )) : <Row label={trips.isLoading ? "Loading…" : "Not available"} />}
      </Section>
    </Sheet>
  );
}
