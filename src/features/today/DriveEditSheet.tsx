import { useId, useState, type ReactNode } from "react";
import { cleanNumber, DurationField, MoreMenu, NumberField, Row, Section, Sheet, WrapInput, WrapSelect } from "../../ui";
import { DAY_STARTS_AT, edits, todayNY, useLedgerEdit, type DriveChange, type DriveRow, type Ledger } from "../ledger";
import { DRIVE_KINDS, newYorkInstant, type DriveKind } from "./drives";
import { driveFacts, driveTitle } from "./format";
import { JobPickerSheet } from "./JobPicker";
import { route } from "./JobSheet";
import { relinkActuals } from "./relink";
import { toMatch } from "./sync";
import { dateOffset, jobDrives } from "./totals";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "14:05" on a New York day as an instant. */
/** A time typed on a work day: before 4 AM it's the small hours after that day, on the next calendar date. */
function nyInstant(day: string, hhmm: string): string {
  const hour = Number(hhmm.split(":")[0] ?? 0);
  return newYorkInstant(hour < DAY_STARTS_AT ? dateOffset(day, 1) : day, hhmm);
}


function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-h-tap items-center gap-3 px-4 py-1.5">
      <label htmlFor={id} className="flex-1">{label}</label>
      {children(id)}
    </div>
  );
}

const input = "w-3/5 text-right";
const select = "select-ios max-w-[60%] rounded-lg bg-fill! py-1.5 pr-6 pl-2.5 text-right text-subhead";

/**
 * One saved drive: what kind it was and which job it was for. A drive entered by hand also keeps its miles,
 * time and stops. Moving a drive to another job moves it out of the first job's drives too.
 */
export function DriveEditSheet({ drive, date, ledger, userId, onClose }: { drive: DriveRow | null; date: string; ledger: Ledger; userId: string; onClose: () => void }) {
  const edit = useLedgerEdit();
  const manual = !drive || drive.source === "manual_car_trip";
  const day = drive?.business_date || date;
  const owner = drive ? ledger.jobs.find(job => job.status !== "cancelled" && jobDrives(job, ledger.drives).some(other => other.id === drive.id)) : undefined;
  const [kind, setKind] = useState<DriveKind | "unclassified">((drive?.category as DriveKind | undefined) ?? "passenger");
  // A drive on no job yet starts on the ride it clearly belongs to, when there is one.
  const [jobId, setJobId] = useState<string>(() => owner?.id ?? drive?.job_id
    ?? (drive ? toMatch(day, ledger).find(entry => entry.drive.id === drive.id)?.suggested.jobId : null) ?? "");
  const [choosing, setChoosing] = useState(false);
  const [miles, setMiles] = useState(drive?.distance_mi != null ? String(drive.distance_mi) : "");
  const [minutes, setMinutes] = useState(drive?.duration_minutes != null ? String(Math.round(drive.duration_minutes * 1000) / 1000) : "");
  const [from, setFrom] = useState(drive?.origin ?? "");
  const [to, setTo] = useState(drive?.destination ?? "");
  const [start, setStart] = useState(drive?.started_at ? clock.format(new Date(drive.started_at)) : "");
  const picked = jobId ? ledger.jobs.find(job => job.id === jobId) : undefined;
  const personal = kind === "personal";
  const ready = !manual || miles !== "" || minutes !== "";

  const save = async () => {
    const change: DriveChange = { category: kind, job_id: personal ? null : jobId || null };
    if (manual) {
      const startedAt = start ? nyInstant(day, start) : null;
      const length = minutes === "" ? null : parseFloat(minutes);
      Object.assign(change, {
        // The database keeps a timed drive on its calendar date; Today shows it on the work day.
        ...(startedAt ? { business_date: todayNY(new Date(startedAt)) } : {}),
        origin: from.trim() || null, destination: to.trim() || null,
        distance_mi: miles === "" ? null : parseFloat(miles), duration_minutes: length,
        started_at: startedAt, ended_at: startedAt && length != null ? new Date(Date.parse(startedAt) + length * 60_000).toISOString() : null,
      });
    }
    const ok = await edit.run(async () => {
      const id = drive ? drive.id : await edits.addDrive(userId, change.business_date ?? day, change);
      if (drive) await edits.updateDrive(drive.id, userId, change);
      // The drives as they now stand, so driving time re-sums from this drive's own minutes.
      const updated: DriveRow = { ...(drive ?? { id, business_date: day, source: "manual_car_trip", source_key: null, reported_fuel_cost: null, fuel_gallons: null }),
        id, job_id: change.job_id, category: kind, origin: change.origin ?? drive?.origin ?? null, destination: change.destination ?? drive?.destination ?? null,
        distance_mi: manual ? (change.distance_mi ?? null) : (drive?.distance_mi ?? null), duration_minutes: manual ? (change.duration_minutes ?? null) : (drive?.duration_minutes ?? null),
        started_at: manual ? (change.started_at ?? null) : (drive?.started_at ?? null), ended_at: manual ? (change.ended_at ?? null) : (drive?.ended_at ?? null) } as DriveRow;
      // Links as they were, with the drive's new miles and minutes: the job it leaves still lists it, the one it joins doesn't yet.
      const before = [...ledger.drives.filter(other => other.id !== id), { ...updated, job_id: drive?.job_id ?? null }];
      const target = personal ? null : jobId || null;
      if (owner && owner.id !== target) {
        const out = relinkActuals(owner, before, id, false);
        if (out) await edits.saveActuals(owner, out, ledger.rentals, day);
      }
      const next = target ? ledger.jobs.find(job => job.id === target) : undefined;
      if (next) {
        const inn = relinkActuals(next, before, id, true);
        if (inn) await edits.saveActuals(next, inn, ledger.rentals, day);
      }
    });
    if (ok) onClose();
  };

  const remove = async () => {
    if (!drive || !window.confirm("Remove this drive?")) return;
    const ok = await edit.run(async () => {
      if (owner) {
        const out = relinkActuals(owner, ledger.drives, drive.id, false);
        if (out) await edits.saveActuals(owner, out, ledger.rentals, day);
      }
      await edits.removeDrive(drive.id, userId);
    });
    if (ok) onClose();
  };

  return (
    <Sheet open onClose={onClose} title={drive ? "Drive" : "Add a drive"}
      trailing={(
        <>
          <button type="button" disabled={!ready || edit.busy} onClick={() => void save()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Save</button>
          {drive && manual ? <MoreMenu below items={[{ label: "Remove drive", onSelect: () => void remove() }]} /> : null}
        </>
      )}>
      {manual ? (
        <Section>
          <NumberField label="Miles" unit="mi" value={miles} onChange={v => setMiles(cleanNumber(v))} />
          <DurationField label="Time" value={minutes} onChange={setMinutes} />
          <Field label="Start">{id => <input id={id} type="time" value={start} onChange={event => setStart(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />}</Field>
          <Field label="From">{id => <WrapInput id={id} value={from} maxLength={250} onChange={setFrom} className={input} />}</Field>
          <Field label="To">{id => <WrapInput id={id} value={to} maxLength={250} onChange={setTo} className={input} />}</Field>
        </Section>
      ) : drive ? (
        <Section>
          <Row label={driveTitle(drive)} subtitle={driveFacts(drive) || undefined} />
        </Section>
      ) : null}
      <Section footer={edit.problem ?? undefined}>
        <Field label="Kind">
          {id => (
            <WrapSelect id={id} value={kind} onChange={value => setKind(value as DriveKind | "unclassified")} className={select}
              options={[...(kind === "unclassified" ? [{ value: "unclassified", label: "Not sure" }] : []), ...Object.entries(DRIVE_KINDS).map(([value, label]) => ({ value, label }))]} />
          )}
        </Field>
        {personal ? null : (
          <Row label="Job" detail={picked ? route(picked) : "No job"} onClick={() => setChoosing(true)} />
        )}
      </Section>
      {choosing ? (
        <JobPickerSheet ledger={ledger} day={day} at={drive?.started_at ?? (start ? nyInstant(day, start) : null)} value={jobId || null}
          onPick={id => { setJobId(id ?? ""); setChoosing(false); }} onClose={() => setChoosing(false)} />
      ) : null}
    </Sheet>
  );
}
