import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { money } from "../../lib/money";
import { Checkmark, ChevronDown, Glass, ChevronRight, MoreMenu, Plus, Search, Section, Sheet } from "../../ui";
import { customerNames, edits, jobEntry, withPending, type DriveRow, type JobRow, type Ledger, type OutboxEntry } from "../ledger";
import { fetchTrips, useAximote } from "./aximote";
import { DRIVE_KINDS, type DriveKind } from "./drives";
import { clockLabel, dayLabel, driveFacts, shortHours } from "./format";
import { dayChoices } from "./jobChoices";
import { JobChoiceRow, JobPickerSheet } from "./JobPicker";
import { route } from "./JobSheet";
import type { Open } from "./layers";
import { DriveRoute } from "./DriveRoute";
import { dayTimeline, saveMatches } from "./match";
import type { JobDraft } from "./newJob";
import { NewJobSheet } from "./NewJobSheet";
import { choiceComplete, saveTrips, toMatch, type Choice } from "./sync";
import { dayTotals } from "./totals";

const round = (n: number) => Math.round(n * 100) / 100;
const kindLabel = (kind: string | null) => (kind && kind in DRIVE_KINDS ? DRIVE_KINDS[kind as DriveKind] : null);
const where = (drive: Pick<DriveRow, "origin" | "destination">) => [drive.origin, drive.destination].filter(Boolean).join(" → ");

/** Where matching starts: a row on Today with how many drives wait, or a check once none do, or once the day is closed. */
export function MatchDrivesRow({ count, closed = false, onOpen }: { count: number; closed?: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={count ? "Match drives, " + count : closed ? "Drives, day closed" : "Drives, all matched"}
      className="mb-3 flex min-h-tap w-full items-center gap-3 rounded-card bg-surface px-4 py-2.5 text-left active:opacity-70">
      <span className="flex-1">{count ? "Match drives" : "Drives"}</span>
      {count ? (
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-tint px-2 text-subhead font-semibold text-white tabular-nums">{count}</span>
      ) : (
        <span className="flex items-center gap-1.5 text-subhead text-label-2"><Checkmark className="w-3.5 text-green" />{closed ? "Closed" : "Matched"}</span>
      )}
      <ChevronRight className="size-3.5 shrink-0 text-label-3" />
    </button>
  );
}

export type Focus = { jobId: string | null; driveId: string } | null;

/**
 * The day as it happened: each job at its time with its drives folded under it, and the drives still to match
 * where they happened, dashed. One button matches them all, one after another; a dashed drive opens on its own.
 * Opening it saves any new drive from Aximote first.
 */
export function DayTimelineSheet({ date, ledger, userId, focus, onClose, onOpen, onMatch, onMatchAll }: {
  date: string; ledger: Ledger; userId: string; focus: Focus; onClose: () => void; onOpen: Open; onMatch: (driveId: string) => void; onMatchAll: () => void;
}) {
  const queryClient = useQueryClient();
  // Saves against a ledger fresh from the server, so a drive saved a moment ago isn't sent twice.
  const refreshing = useIsFetching({ queryKey: ["ledger"] }) > 0;
  const aximote = useAximote();
  const sync = useQuery({
    queryKey: ["drive-sync", userId, date],
    queryFn: async () => {
      const added = await saveTrips(await fetchTrips(date), date, ledger, userId);
      if (added) await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      return added;
    },
    enabled: aximote.connected && !refreshing, staleTime: 60_000, retry: false,
  });
  // Jobs opened or closed by hand; the job a drive was just matched to opens on its own, so it's seen landing there.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const isOpen = (id: string) => toggled[id] ?? focus?.jobId === id;
  const toggle = (id: string) => setToggled(current => ({ ...current, [id]: !isOpen(id) }));
  const items = dayTimeline(date, ledger);
  const day = dayTotals(date, ledger);
  const pending = toMatch(date, ledger).length;
  return (
    <Sheet open onClose={onClose} title={dayLabel(date)} closeLabel="Close"
      trailing={<MoreMenu below items={[{ label: "Add a drive", onSelect: () => onOpen({ kind: "drive", drive: null, date }) }]} />}>
      <section aria-label="The day" className="mb-5 grid grid-cols-3 rounded-card bg-surface px-2 py-3 text-center">
        <Stat label="Take-home" value={money(round(day.takeHome))} />
        <Stat label="Worked" value={shortHours(day.hours)} />
        <Stat label="Per hour" value={day.hours > 0 ? money(round(day.takeHome / day.hours)) : "—"} />
      </section>
      {sync.isError && items.length ? <p role="alert" className="mb-3 px-4 text-footnote text-red">{sync.error.message}</p> : null}
      {!items.length ? (
        <p role={sync.isError ? "alert" : undefined} className="px-4 py-6 text-center text-label-2">
          {sync.isError ? sync.error.message : sync.isLoading ? "Loading…" : "No drives"}
        </p>
      ) : (
        <ol className="relative" aria-label="Timeline">
          <span aria-hidden="true" className="absolute top-4 bottom-4 left-[calc(4.875rem-0.5px)] w-px bg-separator" />
          {items.map(item => item.kind === "job" ? (
            <JobItem key={item.key} job={item.job} drives={item.drives} at={item.at} ledger={ledger} open={isOpen(item.job.id)}
              fresh={focus?.jobId === item.job.id ? focus.driveId : null} onToggle={() => toggle(item.job.id)}
              onDrive={drive => onOpen({ kind: "drive", drive, date })} onJob={() => onOpen({ kind: "job", id: item.job.id })} />
          ) : item.toMatch ? (
            <li key={item.key} className="relative mb-2 flex items-center gap-3">
              <Time at={item.at} />
              <span aria-hidden="true" className="relative z-10 size-3 shrink-0 rounded-full border-2 border-dashed border-tint bg-bg" />
              <button type="button" onClick={() => onMatch(item.drive.id)} aria-label={"Match the " + (item.at ? clockLabel(item.at) + " " : "") + "drive"}
                className="flex min-h-tap min-w-0 flex-1 items-center gap-2 rounded-2xl border border-dashed border-label-3 px-3.5 py-2 text-left active:opacity-70">
                <span className="min-w-0 flex-1">
                  <span className="block wrap-anywhere text-subhead">{where(item.drive) || "Drive"}</span>
                  <span className="block text-footnote text-label-2 tabular-nums">{driveFacts(item.drive)}</span>
                </span>
                <ChevronRight className="size-3.5 shrink-0 text-label-3" />
              </button>
            </li>
          ) : (
            <li key={item.key} className="relative mb-2 flex items-center gap-3">
              <Time at={item.at} />
              <span aria-hidden="true" className="relative z-10 size-3 shrink-0 rounded-full border-2 border-bg bg-label-3" />
              <button type="button" onClick={() => onOpen({ kind: "drive", drive: item.drive, date })}
                className={"flex min-h-tap min-w-0 flex-1 items-center gap-2 rounded-2xl px-3.5 py-2 text-left active:opacity-70 " + (focus?.driveId === item.drive.id ? "bg-tint/10" : "")}>
                <span className="min-w-0 flex-1">
                  <span className="block wrap-anywhere text-subhead text-label-2">{kindLabel(item.drive.category) ?? "Drive"}</span>
                  <span className="block text-footnote text-label-2 tabular-nums">{driveFacts(item.drive)}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {pending ? (
        <div className="material-bar sticky bottom-0 z-20 -mx-4 mt-3 px-4 pt-3 pb-1">
          <button type="button" onClick={onMatchAll} data-glass-host="" className="flex min-h-12 w-full items-center justify-center rounded-full bg-tint font-semibold text-white">
            <Glass tinted />
            {pending === 1 ? "Match 1 drive" : "Match " + pending + " drives"}
          </button>
        </div>
      ) : null}
    </Sheet>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <span className="block text-footnote text-label-2">{label}</span>
      <span className="font-rounded text-[1.25rem] font-bold tabular-nums">{value}</span>
    </span>
  );
}

function Time({ at, className = "" }: { at: string | null; className?: string }) {
  return <span className={"w-[3.75rem] shrink-0 whitespace-nowrap text-right text-footnote text-label-2 tabular-nums " + className}>{at ? clockLabel(at) : ""}</span>;
}

function JobItem({ job, drives, at, ledger, open, fresh, onToggle, onDrive, onJob }: {
  job: JobRow; drives: DriveRow[]; at: string | null; ledger: Ledger; open: boolean; fresh: string | null;
  onToggle: () => void; onDrive: (drive: DriveRow) => void; onJob: () => void;
}) {
  const paid = ledger.payments.filter(row => row.job_id === job.id).reduce((total, row) => total + row.amount, 0);
  const due = job.fare != null && paid < job.fare ? round(job.fare - paid) : 0;
  const facts = [job.fare != null ? money(job.fare) : "No fare", job.working_minutes != null ? shortHours(job.working_minutes / 60) : null].filter(Boolean).join(" · ");
  return (
    <li className="relative mb-2 flex gap-3">
      <Time at={at} className="pt-3" />
      <span aria-hidden="true" className="relative z-10 mt-4 size-3 shrink-0 rounded-full border-2 border-bg bg-tint" />
      <div className="min-w-0 flex-1 overflow-hidden rounded-2xl bg-surface">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-tap w-full items-center gap-2 px-3.5 py-2.5 text-left">
          <span className="min-w-0 flex-1">
            <span className="block wrap-anywhere font-semibold">{route(job)}</span>
            <span className="block text-subhead text-label-2 tabular-nums">
              {facts}{due ? <span className="text-orange"> · Due {money(due)}</span> : null}
            </span>
          </span>
          {drives.length ? <span className="text-footnote text-label-2 tabular-nums">{drives.length}</span> : null}
          <ChevronDown className={"w-3 shrink-0 text-label-3 transition-transform " + (open ? "rotate-180" : "")} />
        </button>
        {open ? (
          <div className="border-t border-separator/60 px-1.5 py-1">
            {drives.map(drive => (
              <button key={drive.id} type="button" onClick={() => onDrive(drive)}
                className={"block w-full rounded-xl px-2 py-1.5 text-left active:bg-fill " + (fresh === drive.id ? "bg-tint/10" : "")}>
                <span className="block wrap-anywhere text-subhead">{kindLabel(drive.category) ?? "Drive"}</span>
                <span className="block wrap-anywhere text-footnote text-label-2 tabular-nums">
                  {[drive.started_at ? clockLabel(drive.started_at) : null, driveFacts(drive)].filter(Boolean).join(" · ")}
                </span>
              </button>
            ))}
            <button type="button" onClick={onJob} className="flex min-h-tap w-full items-center justify-between gap-3 rounded-xl px-2 text-left text-subhead text-tint active:bg-fill">
              Job details<ChevronRight className="size-3 text-label-3" />
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * One drive at a time: what it was, and the job and kind it most likely was. Confirm saves it; Change picks
 * another job or kind and saves. With `advance`, the next drive follows in place until none are left.
 */
export function DriveMatchSheet({ date, driveId, ledger, userId, advance, onClose, onDone }: {
  date: string; driveId: string | null; ledger: Ledger; userId: string; advance: boolean; onClose: () => void;
  /** After a save that ends this sheet: how many drives are left, and where the saved one went. */
  onDone: (left: number, jobId: string | null, driveId: string) => void;
}) {
  const queryClient = useQueryClient();
  // What this sheet saved counts at once, before the refresh brings it back: the next drive's guess already knows it.
  const [saved, setSaved] = useState<{ id: string; choice: Choice }[]>([]);
  const [made, setMade] = useState<OutboxEntry[]>([]);
  const view = asSaved(withPending(ledger, made), saved);
  const done = saved.map(entry => entry.id);
  const live = toMatch(date, view);
  // The drives this sheet goes through, fixed when it opens: a drive saved on its own meanwhile waits on the day.
  const [run] = useState(() => (advance ? live.map(entry => entry.drive.id) : driveId ? [driveId] : live.slice(0, 1).map(entry => entry.drive.id)));
  // The drive on screen, with the job and kind first shown for it: a refresh behind it doesn't swap either.
  const [shown, setShown] = useState<{ drive: DriveRow; suggested: Choice } | null>(null);
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // New jobs already on the server: a retry sends them again unchanged, so they can't be edited any more.
  const [sentJobs, setSentJobs] = useState<string[]>([]);
  const waiting = (id: string) => !done.includes(id) && (shown?.drive.id === id || live.some(other => other.drive.id === id));
  const left = run.filter(waiting);
  const next = run.filter(id => !done.includes(id)).map(id => live.find(other => other.drive.id === id)).find(entry => entry != null);
  const entry = shown && !done.includes(shown.drive.id) ? shown : next;
  if (entry && entry !== shown) setShown(entry);
  const jobs = view.jobs.filter(job => job.business_date === date && job.status === "completed");
  if (!entry) return null;
  const { drive, suggested } = entry;
  // Every drive of the day still to match, for where matching ends.
  const pending = live.filter(other => !done.includes(other.drive.id));
  // The suggested ride may be the night before's, for the drive back after a late ride.
  const job = view.jobs.find(other => other.id === suggested.jobId && other.status === "completed");
  const ready = choiceComplete(suggested);

  const confirm = async (choice: Choice, draft: JobDraft | null = null) => {
    setSaving(true);
    setProblem(null);
    try {
      let day = view;
      if (draft && choice.kind !== "personal" && choice.jobId === draft.id) {
        // A job made while matching goes to the server first, so the drive can join it. Sent again on a retry, it's kept once.
        const created = jobEntry({ userId, pickup: draft.pickup, destination: draft.destination, fare: draft.fare, date: drive.business_date || date,
          paid: draft.paid, workingMinutes: drive.duration_minutes, customer: draft.customer ?? null }, view.rentals, draft.id);
        await edits.addNow(created);
        setSentJobs(current => [...current, draft.id]);
        setMade(current => [...current, created]);
        day = withPending(view, [created]);
      }
      await saveMatches([{ drive, choice }], date, day, userId);
      await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      const rest = pending.filter(other => other.drive.id !== drive.id);
      setSaved(current => [...current, { id: drive.id, choice }]);
      setChanging(false);
      if (!(advance && left.some(id => id !== drive.id))) onDone(rest.length, choice.kind === "personal" ? null : choice.jobId, drive.id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Saving didn’t work. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open onClose={onClose} title="Match drive" closeLabel="Close">
      <section key={drive.id} aria-label="Drive" className="rounded-[1.625rem] bg-surface px-5 pt-4 pb-2 shadow-[0_8px_30px_rgb(0_0_0/0.08)]">
        <p className="flex items-baseline justify-between gap-3">
          <span className="font-rounded text-title2 font-bold tabular-nums">{drive.started_at ? clockLabel(drive.started_at) : "Drive"}</span>
          {advance ? <span className="text-footnote text-label-2 tabular-nums">{done.length + 1} of {done.length + left.length}</span> : null}
        </p>
        <p className="text-subhead text-label-2 tabular-nums">{driveFacts(drive)}</p>
        {where(drive) ? <p className="wrap-anywhere text-subhead">{where(drive)}</p> : null}
        <DriveRoute key={drive.id} drive={drive} userId={userId} />
        <div className="mt-3 rounded-2xl bg-fill px-4 py-3">
          <p className="wrap-anywhere text-headline font-semibold">{suggested.kind === "personal" ? "No job" : job ? route(job) : "No job"}</p>
          <p className="text-subhead text-label-2">{[kindLabel(suggested.kind) ?? "Not sure", suggested.kind !== "personal" && job && job.business_date !== date ? dayLabel(job.business_date) : null].filter(Boolean).join(" · ")}</p>
        </div>
        {problem ? <p role="alert" className="mt-2 text-footnote text-red">{problem}</p> : null}
        <button type="button" disabled={saving} onClick={() => (ready ? void confirm(suggested) : setChanging(true))}
          data-glass-host="" className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full bg-tint font-semibold text-white disabled:opacity-50">
          <Glass tinted />
          {ready ? "Confirm" : "Choose"}
        </button>
        {ready ? (
          <button type="button" disabled={saving} onClick={() => setChanging(true)} className="flex min-h-tap w-full items-center justify-center text-tint active:opacity-70">
            Change
          </button>
        ) : <span className="block h-2" />}
      </section>
      {changing ? (
        <ChangeSheet key={drive.id} drive={drive} date={date} ledger={view} userId={userId} jobs={jobs} customers={customerNames(view.jobs)} sentJobs={sentJobs} initial={suggested} saving={saving} problem={problem}
          onClose={() => setChanging(false)} onSave={(choice, draft) => void confirm(choice, draft)} />
      ) : null}
    </Sheet>
  );
}

/** The ledger with drives this sheet saved already matched as saved. */
function asSaved(ledger: Ledger, saved: readonly { id: string; choice: Choice }[]): Ledger {
  if (!saved.length) return ledger;
  return {
    ...ledger,
    drives: ledger.drives.map(drive => {
      const save = saved.find(entry => entry.id === drive.id);
      return save ? { ...drive, category: save.choice.kind ?? "unclassified", job_id: save.choice.kind === "personal" ? null : save.choice.jobId } : drive;
    }),
  };
}

const KINDS = Object.entries(DRIVE_KINDS) as [DriveKind, string][];

/** Another job, a new one, or none, and the kind of drive; Save matches it. */
function ChangeSheet({ drive, date, ledger, userId, jobs, customers, sentJobs, initial, saving, problem, onClose, onSave }: {
  drive: DriveRow; date: string; ledger: Ledger; userId: string; jobs: JobRow[]; customers: string[]; sentJobs: readonly string[]; initial: Choice; saving: boolean; problem: string | null; onClose: () => void;
  onSave: (choice: Choice, draft: JobDraft | null) => void;
}) {
  const [choice, setChoice] = useState<Choice>(initial);
  const [draft, setDraft] = useState<JobDraft | null>(null);
  const [adding, setAdding] = useState(false);
  const personal = choice.kind === "personal";
  // Once on the server, the new job can't be edited here: a retry sends it again as it was.
  const sent = !!draft && sentJobs.includes(draft.id);
  const listed = !!draft && jobs.some(job => job.id === draft.id);
  const [searching, setSearching] = useState(false);
  // The day's rides, the one nearest the drive first; a ride from another day, once picked, joins them at the top.
  const choices = dayChoices(ledger, date, drive.started_at, personal ? null : choice.jobId);
  const options = [
    ...(draft && !listed ? [{ id: draft.id as string | null, label: route(draft) }] : []),
    { id: null, label: "No job" },
  ];
  const add = (made: JobDraft) => {
    setDraft(made);
    // A drive on a new job is most likely the ride itself, not the drive back from it, whatever was suggested before.
    setChoice(current => ({ jobId: made.id, kind: current.kind && current.kind !== "empty_return" ? current.kind : "passenger" }));
    setAdding(false);
  };
  return (
    <Sheet open onClose={onClose} title={drive.started_at ? clockLabel(drive.started_at) + " drive" : "Drive"}
      trailing={<button type="button" disabled={!choiceComplete(choice) || saving} onClick={() => onSave(choice, draft && choice.jobId === draft.id ? draft : null)} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Save</button>}>
      <DriveRoute drive={drive} userId={userId} className="mb-7" />
      <Section header="Job">
        {choices.map(entry => (
          <JobChoiceRow key={entry.job.id} choice={entry} day={date} disabled={personal} picked={!personal && choice.jobId === entry.job.id}
            onPick={() => setChoice(current => ({ jobId: entry.job.id, kind: current.kind }))} />
        ))}
        {options.map(option => {
          const picked = personal ? option.id === null : choice.jobId === option.id;
          return (
            <button key={option.id ?? "none"} type="button" aria-pressed={picked} disabled={personal}
              onClick={() => setChoice(current => ({ jobId: option.id, kind: current.kind }))}
              className="flex min-h-tap w-full items-center gap-3 px-4 py-2.5 text-left active:bg-fill disabled:text-label-3">
              <span className="min-w-0 flex-1 wrap-anywhere">{option.label}</span>
              {picked ? <Checkmark className="w-4 shrink-0 text-tint" /> : null}
            </button>
          );
        })}
        <button type="button" disabled={personal} onClick={() => setSearching(true)}
          className="flex min-h-tap w-full items-center gap-3 px-4 py-2.5 text-left text-tint active:bg-fill disabled:text-label-3">
          <Search className="size-4 shrink-0" />
          <span className="flex-1">Other ride</span>
        </button>
        <button type="button" disabled={personal} onClick={() => setAdding(true)}
          className="flex min-h-tap w-full items-center gap-3 px-4 py-2.5 text-left text-tint active:bg-fill disabled:text-label-3">
          <Plus className="size-4 shrink-0" />
          <span className="flex-1">{draft && !sent ? "Edit new job" : "New job"}</span>
        </button>
      </Section>
      <Section header="Kind">
        {/* Each chip's button is 44 pt tall; the pill inside keeps its size. */}
        <div className="flex flex-wrap gap-x-2 px-3 py-1">
          {KINDS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={choice.kind === value} onClick={() => setChoice(current => ({ jobId: current.jobId, kind: value }))}
              className="inline-flex min-h-tap items-center active:opacity-70">
              <span className={"inline-flex min-h-9 items-center rounded-full px-3.5 text-subhead " + (choice.kind === value ? "bg-tint text-white" : "bg-fill")}>{label}</span>
            </button>
          ))}
        </div>
      </Section>
      {problem ? <p role="alert" className="px-4 text-footnote text-red">{problem}</p> : null}
      {searching ? (
        <JobPickerSheet ledger={ledger} day={date} at={drive.started_at} value={choice.jobId}
          onPick={id => { setChoice(current => ({ jobId: id, kind: current.kind })); setSearching(false); }} onClose={() => setSearching(false)} />
      ) : null}
      {adding ? <NewJobSheet drive={drive} userId={userId} customers={customers} draft={sent ? null : draft} onClose={() => setAdding(false)} onAdd={add} /> : null}
    </Sheet>
  );
}
