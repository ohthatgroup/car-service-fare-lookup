import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Glass, Close, Plus, Row, Section } from "../../ui";
import { useAccount } from "../account";
import { tally, type Run } from "./plan";
import { NewRunSheet } from "./NewRunSheet";
import { parseCsv, rowsFromCsv, type CsvRow } from "./newRun";
import { ReportScreen } from "./ReportScreen";
import { RunScreen } from "./RunScreen";
import { fetchMarks, withPending, type DeliveryOp } from "./store";
import { useDeliveries } from "./useDeliveries";

/** The Deliveries tab takes the whole screen: the run under way, or the runs before. X goes back to the app. */
export default function DeliveriesScreen() {
  const deliveries = useDeliveries();
  const navigate = useNavigate();
  const [report, setReport] = useState<{ runId: string; ending: boolean } | null>(null);
  const [upload, setUpload] = useState<{ rows: CsvRow[]; fileName: string } | null>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const exit = () => {
    // Back to the screen the tab was opened from, or Today when it was opened on its own.
    if (window.history.length > 1) window.history.back();
    else void navigate({ to: "/today" });
  };
  const { active, marks } = deliveries;

  if (report?.ending && active && report.runId === active.id) {
    return (
      <ReportScreen run={active} marks={marks} onBack={() => setReport(null)}
        onFinish={() => { deliveries.add({ kind: "finish", runId: active.id, at: new Date().toISOString() }); setReport(null); }}
        onRestart={() => { deliveries.add({ kind: "clear", runId: active.id }); setReport(null); }} />
    );
  }
  const past = report && !report.ending ? deliveries.runs.find(run => run.id === report.runId) : null;
  if (past) return <PastReport run={past} pending={deliveries.pending} onBack={() => setReport(null)} />;
  if (active && deliveries.marksStatus !== "ready") {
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
  if (active) return <RunScreen key={active.id} run={active} marks={marks} add={deliveries.add} onExit={exit} onEnd={() => setReport({ runId: active.id, ending: true })} />;

  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-bg">
      <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
        <header className="mb-3 flex items-center justify-between gap-3">
          <button type="button" onClick={exit} aria-label="Close" data-glass-host="" className="glass grid size-tap place-items-center rounded-full text-label-2"><Glass /><Close className="size-5" /></button>
          <label data-glass-host="" className="glass grid size-tap cursor-pointer place-items-center rounded-full text-tint" aria-label="New run">
            <Glass />
            <Plus className="size-5" />
            <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" aria-label="New run from a CSV" onChange={event => {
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
          </label>
        </header>
        <h1 className="mb-4 text-large-title font-bold tracking-tight">Deliveries</h1>
        {fileProblem ? <p role="alert" className="mb-3 px-4 text-subhead text-red">{fileProblem}</p> : null}
        {deliveries.status === "error" ? <p role="alert" className="px-4 text-subhead text-red">No signal. Deliveries show when it's back.</p> : null}
        {deliveries.runs.length ? (
          <Section>
            {deliveries.runs.map(run => <PastRow key={run.id} run={run} pending={deliveries.pending} onOpen={() => setReport({ runId: run.id, ending: false })} />)}
          </Section>
        ) : null}
      </main>
      {upload ? <NewRunSheet rows={upload.rows} fileName={upload.fileName} onClose={() => setUpload(null)} onMade={() => { setUpload(null); deliveries.retry(); }} /> : null}
    </div>
  );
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
  const date = new Date(run.runDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return <Row label={run.name} subtitle={date + " · " + run.plan.stops.length + " stops"} detail={ready ? counts.delivered + " of " + counts.total : undefined} onClick={onOpen} />;
}

function PastReport({ run, pending, onBack }: { run: Run; pending: readonly DeliveryOp[]; onBack: () => void }) {
  const { marks, ready } = useRunMarks(run, pending);
  return <ReportScreen run={run} marks={marks} ready={ready} onBack={onBack} />;
}
