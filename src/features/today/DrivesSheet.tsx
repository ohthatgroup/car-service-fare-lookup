import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { MoreMenu, Row, Section, Sheet } from "../../ui";
import { edits, type DriveRow, type Ledger } from "../ledger";
import { fetchTrips } from "./aximote";
import { DriveEditSheet } from "./DriveEditSheet";
import { DRIVE_KINDS, type DriveKind } from "./drives";
import { driveFacts, driveTitle } from "./format";
import { choiceComplete, saveTrips, toMatch, type Choice } from "./sync";
import { driveNeedsMatch, isCarTrip, jobDrives } from "./totals";

/**
 * The day's drives. Opening it saves any new drive from Aximote; drives still to match come first, each with
 * the job it ended before and its kind suggested, and one Save confirms them. The drives fill in each job's working time.
 */
export function DrivesSheet({ open, onClose, date, ledger, userId }: { open: boolean; onClose: () => void; date: string; ledger: Ledger; userId: string }) {
  const queryClient = useQueryClient();
  // Saves against a ledger fresh from the server, so a drive saved a moment ago isn't sent twice.
  const refreshing = useIsFetching({ queryKey: ["ledger"] }) > 0;
  const sync = useQuery({
    queryKey: ["drive-sync", date],
    queryFn: async () => {
      const added = await saveTrips(await fetchTrips(date), date, ledger, userId);
      if (added) await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      return added;
    },
    enabled: open && !refreshing, staleTime: 60_000, retry: false,
  });
  const jobs = ledger.jobs.filter(job => job.business_date === date && job.status === "completed");
  const pending = toMatch(date, ledger);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ drive: DriveRow | null; key: number } | null>(null);
  const choice = (entry: (typeof pending)[number]): Choice => choices[entry.drive.id] ?? entry.suggested;
  const toSave = pending.filter(entry => choiceComplete(choice(entry)));
  // Matched drives under the job they belong to, then by kind, in the order they started.
  const saved = ledger.drives.filter(drive => isCarTrip(drive) && drive.business_date === date && !driveNeedsMatch(drive, ledger.jobs))
    .sort((a, b) => (a.started_at ?? "").localeCompare(b.started_at ?? ""));
  const groups: { key: string; header: string; drives: DriveRow[] }[] = [];
  for (const drive of saved) {
    const job = ledger.jobs.find(other => other.status !== "cancelled" && jobDrives(other, ledger.drives).some(d => d.id === drive.id));
    const key = job ? job.id : drive.category;
    const header = job ? [job.pickup, job.destination].filter(Boolean).join(" → ") || "Job" : (DRIVE_KINDS[drive.category as DriveKind] as string | undefined) ?? "Other";
    const group = groups.find(entry => entry.key === key);
    if (group) group.drives.push(drive);
    else groups.push({ key, header, drives: [drive] });
  }

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const matched = toSave.map(entry => ({ drive: entry.drive, choice: choice(entry) }));
      for (const { drive, choice: c } of matched) {
        await edits.updateDrive(drive.id, userId, { category: c.kind ?? "unclassified", job_id: c.kind === "personal" ? null : c.jobId });
      }
      // Each job with newly matched drives: its drives become its working time (plus any waiting already recorded).
      for (const job of jobs) {
        const added = matched.filter(entry => entry.choice.kind !== "personal" && entry.choice.jobId === job.id).map(entry => entry.drive);
        if (!added.length || job.fare == null) continue;
        const existing = jobDrives(job, ledger.drives).filter(drive => !added.some(other => other.id === drive.id));
        const driving = [...existing, ...added].reduce((total, drive) => total + (drive.duration_minutes ?? 0), 0);
        await edits.saveActuals(job, { fare: job.fare, driving, waiting: job.waiting_minutes ?? 0, driveIds: [...existing, ...added].map(drive => drive.id), paid: false }, ledger.rentals, date);
      }
      await queryClient.invalidateQueries({ queryKey: ["ledger"] });
      setChoices({});
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Saving didn’t work. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const empty = !pending.length && !groups.length;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Drives"
      trailing={(
        <>
          {toSave.length ? <button type="button" disabled={saving} onClick={() => void save()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Save</button> : null}
          <MoreMenu below items={[{ label: "Add a drive", onSelect: () => setEditing({ drive: null, key: Date.now() }) }]} />
        </>
      )}
    >
      {sync.isLoading && empty ? <p className="px-4 py-6 text-center text-label-2">Loading…</p> : null}
      {sync.isError ? <p role="alert" className="px-4 py-6 text-center text-label-2">{sync.error.message}</p> : null}
      {sync.isSuccess && empty ? <p className="px-4 py-6 text-center text-label-2">No drives</p> : null}
      {pending.length ? (
        <Section header="To match" footer={problem ?? undefined}>
          {pending.map(entry => (
            <MatchRow key={entry.drive.id} drive={entry.drive} choice={choice(entry)} jobs={jobs}
              onChange={c => setChoices(current => ({ ...current, [entry.drive.id]: c }))} onEdit={() => setEditing({ drive: entry.drive, key: Date.now() })} />
          ))}
        </Section>
      ) : null}
      {groups.map(group => (
        <Section key={group.key} header={group.header}>
          {group.drives.map(drive => (
            <Row key={drive.id} label={driveTitle(drive)} subtitle={driveFacts(drive) || undefined} onClick={() => setEditing({ drive, key: Date.now() })} />
          ))}
        </Section>
      ))}
      {editing ? <DriveEditSheet key={editing.key} drive={editing.drive} date={date} ledger={ledger} userId={userId} onClose={() => setEditing(null)} /> : null}
    </Sheet>
  );
}

function MatchRow({ drive, choice, jobs, onChange, onEdit }: {
  drive: DriveRow; choice: Choice; jobs: Ledger["jobs"]; onChange: (choice: Choice) => void; onEdit: () => void;
}) {
  const jobId = useId();
  const kindId = useId();
  const facts = [driveTitle(drive), driveFacts(drive)].filter(Boolean).join(" · ");
  return (
    <div className="px-4 py-2.5">
      <button type="button" onClick={onEdit} className="block w-full text-left text-subhead active:opacity-70">{facts}</button>
      <div className="mt-1.5 flex gap-2">
        <label htmlFor={jobId} className="sr-only">Job</label>
        <select id={jobId} value={choice.kind === "personal" ? "" : (choice.jobId ?? "")} disabled={choice.kind === "personal"}
          onChange={event => onChange({ jobId: event.target.value || null, kind: choice.kind ?? "passenger" })}
          className="select-ios min-h-9 min-w-0 flex-1 rounded-lg bg-fill! pr-6 pl-2.5 text-subhead disabled:text-label-3">
          <option value="">No job</option>
          {jobs.map(job => <option key={job.id} value={job.id}>{[job.pickup, job.destination].filter(Boolean).join(" → ") || "Job"}</option>)}
        </select>
        <label htmlFor={kindId} className="sr-only">Kind of drive</label>
        <select id={kindId} value={choice.kind ?? ""} onChange={event => onChange({ jobId: choice.jobId, kind: (event.target.value || null) as DriveKind | null })}
          className="select-ios min-h-9 min-w-0 flex-1 rounded-lg bg-fill! pr-6 pl-2.5 text-subhead">
          <option value="">Not sure</option>
          {Object.entries(DRIVE_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
    </div>
  );
}
