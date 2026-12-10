import { useEffect, useMemo, useRef, useState } from "react";
import { Glass, Checkmark, Close, LocationArrow, MoreMenu } from "../../ui";
import { inRetryRound, lastMarkedStop, nextStop, openAt, tally, type Mark, type Marks, type Package, type Run, type Stop } from "./plan";
import { RunMap, useHere, useLiveLeg } from "./RunMap";
import type { MapView } from "./runMapGl";
import { MissedSheet, StopsSheet } from "./RunSheets";
import { reorder } from "./newRun";
import { runLink, shareLink, type DeliveryOp } from "./store";

type Place = { n: number; picked: boolean };
type Undo = { label: string; ops: DeliveryOp[]; stop: number };

/** A run under way: the map, and the current stop's card with a row for each package. */
export function RunScreen({ run, marks, add, onExit, onEnd }: {
  run: Run; marks: Marks; add: (op: DeliveryOp) => void; onExit: () => void; onEnd: () => void;
}) {
  const plan = run.plan;
  const [picked, setPicked] = useState<Place | null>(null);
  const [from, setFrom] = useState<Place | null>(null);
  const [holding, setHolding] = useState<number | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [reordering, setReordering] = useState(false);
  /** A word for a moment, like "Link copied". */
  const [note, setNote] = useState<string | null>(null);
  const share = () => {
    runLink(run.id).then(url => shareLink(url, run.name)).then(result => {
      if (result === "copied") { setNote("Link copied"); later(() => setNote(null), 2000); }
    }, () => { setNote("No signal"); later(() => setNote(null), 2000); });
  };
  /** A person found by a search, lit up on their stop's card for a moment. */
  const [found, setFound] = useState<number | null>(null);
  const [sheet, setSheet] = useState<{ kind: "stops" } | { kind: "missed"; stop: Stop; item: Package } | null>(null);
  const timers = useRef<number[]>([]);
  const advance = useRef<number | null>(null);
  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    if (advance.current) clearTimeout(advance.current);
  }, []);

  const here = useHere();
  const retryRound = inRetryRound(plan, marks);
  const byNumber = (n: number | null | undefined) => plan.stops.find(stop => stop.n === n) ?? null;
  const pickedStop = picked ? byNumber(picked.n) : null;
  const lastStop = lastMarkedStop(plan, marks);
  // A stop picked from the list or the map shows even when it's done, so its marks can be changed. After a reopen,
  // a stop left half done comes back before the run moves past it.
  const current = byNumber(holding)
    ?? pickedStop
    ?? (!from && lastStop && openAt(lastStop, marks, retryRound).length ? lastStop : null)
    ?? nextStop(plan, marks, from ?? (lastStop ? { n: lastStop.n, picked: false } : null));
  const currentDone = !!current && !openAt(current, marks, retryRound).length && holding !== current.n;
  const counts = tally(plan, marks);

  const later = (run: () => void, ms: number) => { timers.current.push(window.setTimeout(run, ms)); };

  /** Marks a package. Once the stop has nothing left, the card stays a moment with its checks, then moves on. */
  const mark = (stop: Stop, item: Package, next: Mark | null, photo?: string | null) => {
    const before = marks.get(item.id) ?? null;
    const op: DeliveryOp = next ? { kind: "mark", runId: run.id, mark: next, ...(photo !== undefined ? { photo } : {}) } : { kind: "unmark", runId: run.id, packageId: item.id };
    add(op);
    // A change that drops a saved photo can't be undone here (the phone doesn't hold the photo), so it offers no Undo.
    const dropsPhoto = !!before?.hasPhoto && (!next || photo !== undefined);
    if (dropsPhoto) setUndo(null);
    else setUndo({ label: next ? (next.status === "delivered" ? "Delivered" : "Not delivered") : "Unmarked", stop: stop.n,
      ops: [before ? { kind: "mark", runId: run.id, mark: before, ...(photo ? { photo: null } : {}) } : { kind: "unmark", runId: run.id, packageId: item.id }] });
    later(() => setUndo(null), 5000);
    const after = new Map(marks);
    if (next) after.set(item.id, next);
    else after.delete(item.id);
    if (next && !openAt(stop, after, inRetryRound(plan, after)).length) {
      setHolding(stop.n);
      if (advance.current) clearTimeout(advance.current);
      advance.current = window.setTimeout(() => {
        advance.current = null;
        setFrom({ n: stop.n, picked: picked?.n === stop.n && picked.picked });
        setPicked(null);
        setHolding(null);
      }, 800);
    }
  };

  /** Puts the last mark back as it was, and the card back on its stop. */
  const takeBack = (last: Undo) => {
    if (advance.current) clearTimeout(advance.current);
    advance.current = null;
    last.ops.forEach(add);
    setUndo(null);
    setHolding(null);
    setPicked({ n: last.stop, picked: picked?.n === last.stop && picked.picked });
  };

  /** Puts the open stops in the best order for the drive from here, `first` leading (or the stop the driver is at). */
  const reoptimize = (first: Stop | null) => {
    if (reordering) return;
    setReordering(true);
    const lead = first ?? (current && openAt(current, marks, retryRound).length ? current : null);
    const keyOf = (stop: Stop) => stop.packages[0]?.id;
    reorder(plan, marks, { first: lead, here }).then(next => {
      add({ kind: "plan", runId: run.id, plan: next });
      const now = lead ? next.stops.find(stop => keyOf(stop) === keyOf(lead)) : next.stops.find(stop => openAt(stop, marks, retryRound).length);
      if (advance.current) clearTimeout(advance.current);
      advance.current = null;
      setUndo(null);
      setHolding(null);
      setFrom(null);
      setPicked(now ? { n: now.n, picked: false } : null);
    }, () => undefined).finally(() => setReordering(false));
  };

  const [recenter, setRecenter] = useState(0);
  /** Back to the next stop in the run, with the map on the driver and that stop. */
  const backToNext = () => {
    if (advance.current) clearTimeout(advance.current);
    advance.current = null;
    setHolding(null);
    setPicked(null);
    setFrom(null);
    setRecenter(count => count + 1);
  };

  /** Opens a stop to look at it, without re-ordering the run. */
  const show = (n: number) => {
    setHolding(null);
    setPicked({ n, picked: true });
  };

  /** A stop picked out of order leads, and the rest is re-ordered from it. A done stop just opens, to change its marks. */
  const pick = (n: number) => {
    if (n === current?.n) return;
    setHolding(null);
    setPicked({ n, picked: true });
    const stop = byNumber(n);
    if (stop && openAt(stop, marks, retryRound).length) reoptimize(stop);
  };

  const liveLeg = useLiveLeg(here, current?.at ?? null, current?.leg ?? null);
  const view: MapView = useMemo(() => ({
    pins: plan.stops.map(stop => ({ n: stop.n, at: stop.at, state: stop.n === current?.n ? "current" : openAt(stop, marks, retryRound).length ? "open" : "done" })),
    leg: liveLeg,
    from: lastStop && lastStop.n !== current?.n ? lastStop.at : null,
    here,
    end: plan.end?.at ?? null,
    bottom: 300,
  }), [plan, marks, retryRound, current, lastStop, here, liveLeg]);

  return (
    <div className="fixed inset-0 z-30 overflow-hidden bg-bg">
      <RunMap view={view} onPick={pick} recenter={recenter} />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <button type="button" onClick={onExit} aria-label="Close" className="glass pointer-events-auto grid size-tap place-items-center rounded-full text-label-2">
          <Close className="size-5" />
        </button>
        <span className="glass pointer-events-auto flex min-h-tap items-center rounded-full px-4 text-subhead font-semibold tabular-nums">{counts.marked} of {counts.total}</span>
        <div className="pointer-events-none flex flex-col items-center gap-3">
        <div className="glass pointer-events-auto rounded-full">
          <MoreMenu below items={[{ label: "Stops", onSelect: () => setSheet({ kind: "stops" }) }, { label: "Re-optimize", onSelect: () => reoptimize(null) }, { label: "Share link", onSelect: share }, { label: "End run", onSelect: onEnd }]} />
        </div>
        <button type="button" onClick={backToNext} aria-label="Center on me" className="glass pointer-events-auto grid size-tap place-items-center rounded-full text-tint">
          <LocationArrow className="size-5" />
        </button>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 px-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        {note ? (
          <div className="mx-auto mb-2 w-fit rounded-full bg-[#1c1c1e]/90 px-4 py-2.5 text-subhead text-white shadow-lg" role="status">{note}</div>
        ) : reordering ? (
          <div className="mx-auto mb-2 w-fit rounded-full bg-[#1c1c1e]/90 px-4 py-2.5 text-subhead text-white shadow-lg" role="status">Re-optimizing</div>
        ) : undo ? (
          <div className="mx-auto mb-2 flex w-fit items-center gap-3 rounded-full bg-[#1c1c1e]/90 py-1.5 pr-1.5 pl-4 text-subhead text-white shadow-lg" role="status">
            <span>{undo.label}</span>
            <button type="button" className="min-h-9 rounded-full bg-white/15 px-3 font-semibold" onClick={() => takeBack(undo)}>Undo</button>
          </div>
        ) : null}
        <div className="glass mx-auto max-w-xl rounded-[1.75rem] px-3 pt-4 pb-2 shadow-[0_8px_32px_rgb(0_0_0/0.18)]">
          {current ? (
            <StopCard stop={current} total={plan.stops.length} marks={marks} retryRound={retryRound} found={found}
              onDelivered={(item) => {
                const had = marks.get(item.id);
                if (had?.status === "delivered") mark(current, item, null);
                else mark(current, item, { packageId: item.id, status: "delivered", markedAt: new Date().toISOString() });
              }}
              onMissed={(item) => setSheet({ kind: "missed", stop: current, item })}
            />
          ) : null}
          {current && currentDone ? (
            <button type="button" onClick={() => { setFrom({ n: current.n, picked: picked?.n === current.n && picked.picked }); setPicked(null); }}
              data-glass-host="" className="glass-tint mt-2 mb-1 min-h-[3.25rem] w-full rounded-full text-headline font-semibold"><Glass tinted />Next stop</button>
          ) : null}
          {current ? null : (
            <div className="px-1 pb-2">
              <h1 className="mb-3 text-title2 font-bold tracking-tight">All stops done</h1>
              <button type="button" onClick={onEnd} data-glass-host="" className="glass-tint min-h-[3.25rem] w-full rounded-full text-headline font-semibold"><Glass tinted />End run</button>
            </div>
          )}
        </div>
      </div>
      {sheet?.kind === "stops" ? <StopsSheet plan={plan} marks={marks} current={current?.n ?? null} onPick={n => { pick(n); setSheet(null); }}
        onFind={(n, packageId) => { show(n); setFound(packageId); later(() => setFound(null), 4000); setSheet(null); }} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === "missed" ? (
        <MissedSheet item={sheet.item} mark={marks.get(sheet.item.id) ?? null} onClose={() => setSheet(null)}
          onSave={(next, photo) => { mark(sheet.stop, sheet.item, next, photo); setSheet(null); }}
          onClear={() => { mark(sheet.stop, sheet.item, null); setSheet(null); }} />
      ) : null}
    </div>
  );
}

function StopCard({ stop, total, marks, retryRound, found, onDelivered, onMissed }: {
  stop: Stop; total: number; marks: Marks; retryRound: boolean; found: number | null; onDelivered: (item: Package) => void; onMissed: (item: Package) => void;
}) {
  return (
    <>
      <div className="mb-1 flex items-baseline justify-between gap-3 px-1">
        <h1 className="text-title2 font-bold tracking-tight wrap-anywhere">{stop.label}</h1>
        <span className="shrink-0 text-subhead text-label-2 tabular-nums">{stop.n} of {total}</span>
      </div>
      <div className="max-h-[48dvh] divide-y divide-separator/60 overflow-y-auto overscroll-contain">
        {stop.packages.map(item => {
          const mark = marks.get(item.id) ?? null;
          // In the last round, packages already done stay shown but out of the way.
          const settled = retryRound && !(mark?.status === "missed" && mark.retry);
          return <PackageRow key={item.id} item={item} mark={mark} settled={settled} found={found === item.id} onDelivered={() => onDelivered(item)} onMissed={() => onMissed(item)} />;
        })}
      </div>
    </>
  );
}

function PackageRow({ item, mark, settled, found, onDelivered, onMissed }: {
  item: Package; mark: Mark | null; settled: boolean; found: boolean; onDelivered: () => void; onMissed: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (found) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [found]);
  const line = [item.door, item.unit ? "Unit " + item.unit : null, item.entrance ? "Check entrance" : null].filter(Boolean).join(" · ");
  const detail = mark?.status === "missed" ? [mark.reason, mark.note].filter(Boolean).join(" · ") : null;
  const body = (
    <>
      <span className={"block wrap-anywhere " + (mark ? "text-label-2" : "")}>{item.name}</span>
      {line ? <span className="block text-subhead text-label-2 wrap-anywhere">{line}</span> : null}
      {detail ? <span className="block text-subhead text-orange wrap-anywhere">{detail}</span> : null}
    </>
  );
  const delivered = mark?.status === "delivered";
  const missed = mark?.status === "missed";
  return (
    <div ref={ref} data-found={found || undefined} className={"flex min-h-tap items-center gap-1 rounded-xl transition-colors duration-500 " + (found ? "bg-tint/15 " : "") + (settled && !found ? "opacity-50" : "")}>
      {/* The rest of the row calls the person, so a call is one tap. */}
      {item.phone ? (
        <a href={"tel:" + item.phone} aria-label={"Call " + item.name} className="min-w-0 flex-1 rounded-xl px-1 py-2.5 active:bg-fill">{body}</a>
      ) : (
        <div className="min-w-0 flex-1 px-1 py-2.5">{body}</div>
      )}
      <button type="button" onClick={onMissed} disabled={settled} aria-label={(missed ? "Not delivered: " : "Not delivered ") + item.name} aria-pressed={missed}
        className={"grid size-tap shrink-0 place-items-center rounded-full " + (missed ? "bg-orange text-white" : "bg-fill text-label-2")}>
        <Close className="size-5" />
      </button>
      <button type="button" onClick={onDelivered} disabled={settled && !missed} aria-label={(delivered ? "Delivered: " : "Delivered ") + item.name} aria-pressed={delivered}
        className={"grid size-tap shrink-0 place-items-center rounded-full " + (delivered ? "bg-green text-white" : "bg-tint/12 text-tint")}>
        <Checkmark className="w-4.5" />
      </button>
    </div>
  );
}
