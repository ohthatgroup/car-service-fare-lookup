import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Close, Row, Section } from "../../ui";
import { useAccount } from "../account";
import { tally, type Mark, type Run } from "./plan";
import { ReportScreen } from "./ReportScreen";
import { RunScreen } from "./RunScreen";
import { fetchMarks } from "./store";
import { useDeliveries } from "./useDeliveries";

/** The Deliveries tab takes the whole screen: the run under way, or the runs before. X goes back to the app. */
export default function DeliveriesScreen() {
  const deliveries = useDeliveries();
  const navigate = useNavigate();
  const [report, setReport] = useState<{ runId: string; ending: boolean } | null>(null);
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
  if (past) return <PastReport run={past} onBack={() => setReport(null)} />;
  if (active && deliveries.marksStatus !== "ready") {
    return (
      <div className="fixed inset-0 z-30 bg-bg">
        <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
          <header className="mb-3 flex items-center justify-between gap-3">
            <button type="button" onClick={exit} aria-label="Close" className="glass grid size-tap place-items-center rounded-full text-label-2"><Close className="size-5" /></button>
            {deliveries.marksStatus === "error" ? <button type="button" onClick={deliveries.retry} className="glass min-h-tap rounded-full px-4 text-headline font-semibold">Try again</button> : null}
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
          <button type="button" onClick={exit} aria-label="Close" className="glass grid size-tap place-items-center rounded-full text-label-2"><Close className="size-5" /></button>
        </header>
        <h1 className="mb-4 text-large-title font-bold tracking-tight">Deliveries</h1>
        {deliveries.status === "error" ? <p role="alert" className="px-4 text-subhead text-red">No signal. Deliveries show when it's back.</p> : null}
        {deliveries.runs.length ? (
          <Section>
            {deliveries.runs.map(run => <PastRow key={run.id} run={run} onOpen={() => setReport({ runId: run.id, ending: false })} />)}
          </Section>
        ) : null}
      </main>
    </div>
  );
}

function useRunMarks(run: Run) {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  const query = useQuery({ queryKey: ["deliveries", userId, "marks", run.id], queryFn: () => fetchMarks(run.id), enabled: !!userId });
  return { marks: new Map<number, Mark>((query.data ?? []).map(mark => [mark.packageId, mark])), ready: !!query.data };
}

function PastRow({ run, onOpen }: { run: Run; onOpen: () => void }) {
  const { marks, ready } = useRunMarks(run);
  const counts = tally(run.plan, marks);
  const date = new Date(run.runDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return <Row label={run.name} subtitle={date + " · " + run.plan.stops.length + " stops"} detail={ready ? counts.delivered + " of " + counts.total : undefined} onClick={onOpen} />;
}

function PastReport({ run, onBack }: { run: Run; onBack: () => void }) {
  const { marks, ready } = useRunMarks(run);
  return <ReportScreen run={run} marks={marks} ready={ready} onBack={onBack} />;
}
