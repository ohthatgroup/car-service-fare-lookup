import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { money } from "../../lib/money";
import { Glass, Close, MoreMenu, Plus, Row, Screen, Section } from "../../ui";
import { workDay } from "../ledger";
import { nyTimeLabel, RideSheet, useRides, type Ride } from "../rides";
import { useAccount } from "../account";
import { tally, type Run } from "./plan";
import { NewRunSheet } from "./NewRunSheet";
import { parseCsv, rowsFromCsv, type CsvRow } from "./newRun";
import { ReportScreen } from "./ReportScreen";
import { RunScreen } from "./RunScreen";
import { fetchMarks, withPending, type DeliveryOp } from "./store";
import { useDeliveries } from "./useDeliveries";

/**
 * The Routes tab: the delivery run under way and the runs before. A run opens to the whole screen; its X comes back here.
 */
export default function DeliveriesScreen({ runOpen, onRunOpen }: { runOpen: boolean; onRunOpen: (open: boolean) => void }) {
  const deliveries = useDeliveries();
  const setRunOpen = onRunOpen;
  const [report, setReport] = useState<{ runId: string; ending: boolean } | null>(null);
  const [upload, setUpload] = useState<{ rows: CsvRow[]; fileName: string } | null>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const rides = useRides();
  const [rideSheet, setRideSheet] = useState<{ ride: Ride | null; key: number } | null>(null);
  const csv = useRef<HTMLInputElement>(null);
  const exit = () => setRunOpen(false);
  const { active, marks } = deliveries;
  // The run and its reports take the whole screen, so the tab bar steps aside while one shows.
  const fullScreen = (runOpen && !!active) || !!report;
  useEffect(() => {
    document.documentElement.toggleAttribute("data-full-screen", fullScreen);
    return () => document.documentElement.removeAttribute("data-full-screen");
  }, [fullScreen]);

  if (report?.ending && active && report.runId === active.id) {
    return (
      <ReportScreen run={active} marks={marks} onBack={() => setReport(null)}
        onFinish={() => { deliveries.add({ kind: "finish", runId: active.id, at: new Date().toISOString() }); setReport(null); setRunOpen(false); }}
        onRestart={() => { deliveries.add({ kind: "clear", runId: active.id }); setReport(null); }} />
    );
  }
  const past = report && !report.ending ? deliveries.runs.find(run => run.id === report.runId) : null;
  if (past) return <PastReport run={past} pending={deliveries.pending} onBack={() => setReport(null)} />;
  if (runOpen && active && deliveries.marksStatus !== "ready") {
    return (
      <div className="fixed inset-0 z-30 bg-bg">
        <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
          <header className="mb-3 flex items-center justify-between gap-3">
            <button type="button" onClick={exit} aria-label="Close" data-glass-host="" className="glass grid size-tap place-items-center rounded-full text-label-2"><Glass /><Close className="size-5" /></button>
            {deliveries.marksStatus === "error" ? <button type="button" onClick={deliveries.retry} data-glass-host="" className="glass min-h-tap rounded-full px-4 text-headline font-semibold"><Glass />Try again</button> : null}
          </header>
          <h1 className="mb-4 text-large-title font-bold tracking-tight">{active.name}</h1>
          {deliveries.marksStatus === "error" ? <p role="alert" className="px-4 text-subhead text-red">No signal. The run opens when it's back.</p> : null}
        </main>
      </div>
    );
  }
  if (runOpen && active) return <RunScreen key={active.id} run={active} marks={marks} add={deliveries.add} onExit={exit} onEnd={() => setReport({ runId: active.id, ending: true })} />;

  const done = deliveries.runs.filter(run => run !== active);
  return (
    <>
      <Screen
        title="Routes"
        trailing={
          <>
            <MoreMenu label="Add" below buttonClassName="glass grid size-tap place-items-center rounded-full text-tint"
              icon={<><Glass /><Plus className="size-6" /></>}
              items={[{ label: "Ride", onSelect: () => setRideSheet({ ride: null, key: Date.now() }) }, { label: "Delivery route", onSelect: () => csv.current?.click() }]} />
            <input ref={csv} type="file" accept=".csv,text/csv,text/plain" className="sr-only" aria-label="New run from a CSV" onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setFileProblem(null);
              file.text().then(text => {
                const rows = rowsFromCsv(parseCsv(text));
                if (rows?.length) setUpload({ rows, fileName: file.name });
                else setFileProblem("No addresses in " + file.name);
              }, () => setFileProblem("That file didn't open"));
            }} />
          </>
        }
      >
        {fileProblem ? <p role="alert" className="mb-3 px-4 text-subhead text-red">{fileProblem}</p> : null}
        {deliveries.status === "error" ? <p role="alert" className="px-4 text-subhead text-red">No signal. Routes show when it's back.</p> : null}
        {rides.status === "error" ? <p role="alert" className="px-4 text-subhead text-red">No signal. Rides show when it's back.</p> : null}
        {active ? (
          <Section header="Under way">
            <ActiveRow run={active} marks={marks} ready={deliveries.marksStatus === "ready"} onOpen={() => setRunOpen(true)} />
          </Section>
        ) : null}
        {rideDays(rides.rides).map(([day, list]) => (
          <Section key={day} header={dayHeader(day)}>
            {list.map(ride => <RideRow key={ride.id} ride={ride} onOpen={() => setRideSheet({ ride, key: Date.now() })} />)}
          </Section>
        ))}
        {done.length ? (
          <Section header="Done">
            {done.map(run => <PastRow key={run.id} run={run} pending={deliveries.pending} onOpen={() => setReport({ runId: run.id, ending: false })} />)}
          </Section>
        ) : null}
      </Screen>
      {rideSheet ? <RideSheet key={rideSheet.key} open ride={rideSheet.ride} rides={rides} onClose={() => setRideSheet(null)} /> : null}
      {upload ? <NewRunSheet rows={upload.rows} fileName={upload.fileName} onClose={() => setUpload(null)} onMade={() => { setUpload(null); deliveries.retry(); setRunOpen(true); }} /> : null}
    </>
  );
}

/** Rides by day, soonest first. */
function rideDays(rides: readonly Ride[]): [string, Ride[]][] {
  const days = new Map<string, Ride[]>();
  for (const ride of rides) days.set(ride.rideDate, [...(days.get(ride.rideDate) ?? []), ride]);
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function dayHeader(day: string): string {
  const today = workDay();
  const tomorrow = new Date(today + "T12:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const label = new Date(day + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return day === today ? "Today · " + label : day === tomorrow.toISOString().slice(0, 10) ? "Tomorrow · " + label : label;
}

function RideRow({ ride, onOpen }: { ride: Ride; onOpen: () => void }) {
  const parts = [ride.leaveAt ? "Leave " + nyTimeLabel(ride.leaveAt) : null, ride.firstStopAt ? "First stop " + nyTimeLabel(ride.firstStopAt) : null, ride.stops.length ? ride.stops.length + (ride.stops.length === 1 ? " stop" : " stops") : null].filter(Boolean);
  return <Row label={ride.start + " → " + ride.end} subtitle={parts.join(" · ") || undefined} detail={ride.fare == null ? undefined : money(ride.fare)} onClick={onOpen} />;
}

const shortDate = (runDate: string) => new Date(runDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

function ActiveRow({ run, marks, ready, onOpen }: { run: Run; marks: ReturnType<typeof useDeliveries>["marks"]; ready: boolean; onOpen: () => void }) {
  const counts = tally(run.plan, marks);
  return <Row label={run.name} subtitle={shortDate(run.runDate) + " · " + run.plan.stops.length + " stops"} detail={ready ? counts.delivered + " of " + counts.total : undefined} onClick={onOpen} />;
}

function useRunMarks(run: Run, pending: readonly DeliveryOp[]) {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const query = useQuery({ queryKey: ["deliveries", userId, "marks", run.id], queryFn: () => fetchMarks(run.id), enabled: !!userId });
  return { marks: withPending(query.data ?? [], pending, run.id), ready: !!query.data };
}

function PastRow({ run, pending, onOpen }: { run: Run; pending: readonly DeliveryOp[]; onOpen: () => void }) {
  const { marks, ready } = useRunMarks(run, pending);
  const counts = tally(run.plan, marks);
  return <Row label={run.name} subtitle={shortDate(run.runDate) + " · " + run.plan.stops.length + " stops"} detail={ready ? counts.delivered + " of " + counts.total : undefined} onClick={onOpen} />;
}

function PastReport({ run, pending, onBack }: { run: Run; pending: readonly DeliveryOp[]; onBack: () => void }) {
  const { marks, ready } = useRunMarks(run, pending);
  return <ReportScreen run={run} marks={marks} ready={ready} onBack={onBack} />;
}
