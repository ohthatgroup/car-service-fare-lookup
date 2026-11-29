import { useId, useState, type ReactNode } from "react";
import { cleanNumber, MoreMenu, NumberField, Row, Section, Sheet } from "../../ui";
import { edits, useLedgerEdit, type DriveChange, type DriveRow, type Ledger } from "../ledger";
import { DRIVE_KINDS, newYorkMidnight, type DriveKind } from "./drives";
import { hoursLabel } from "./format";
import { route } from "./JobSheet";
import { relinkActuals } from "./relink";
import { dateOffset, jobDrives } from "./totals";

const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "14:05" on a New York day as an instant. */
function nyInstant(date: string, hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return new Date(Date.parse(newYorkMidnight(date)) + (h * 60 + m) * 60_000).toISOString();
}

export const driveTitle = (drive: Pick<DriveRow, "origin" | "destination" | "started_at">) =>
  [drive.started_at ? time.format(new Date(drive.started_at)) : null, [drive.origin, drive.destination].filter(Boolean).join(" → ") || null].filter(Boolean).join(" · ") || "Drive";

export const driveFacts = (drive: Pick<DriveRow, "distance_mi" | "duration_minutes">) =>
  [drive.distance_mi != null ? Math.round(drive.distance_mi * 10) / 10 + " mi" : null, drive.duration_minutes != null ? hoursLabel(drive.duration_minutes / 60) : null].filter(Boolean).join(" · ");

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <label htmlFor={id} className="flex-1">{label}</label>
      {children(id)}
    </div>
  );
}

const input = "w-40 bg-transparent text-right outline-none placeholder:text-label-3";
const select = "select-ios min-h-9 max-w-[60%] rounded-lg bg-fill! pr-6 pl-2.5 text-subhead";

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
  const [jobId, setJobId] = useState<string>(owner?.id ?? drive?.job_id ?? "");
  const [miles, setMiles] = useState(drive?.distance_mi != null ? String(drive.distance_mi) : "");
  const [minutes, setMinutes] = useState(drive?.duration_minutes != null ? String(Math.round(drive.duration_minutes * 1000) / 1000) : "");
  const [from, setFrom] = useState(drive?.origin ?? "");
  const [to, setTo] = useState(drive?.destination ?? "");
  const [start, setStart] = useState(drive?.started_at ? clock.format(new Date(drive.started_at)) : "");
  const jobs = ledger.jobs.filter(job => job.id === jobId || (job.status === "completed" && (job.business_date === day || job.business_date === dateOffset(day, -1))));
  const personal = kind === "personal";
  const ready = !manual || miles !== "" || minutes !== "";

  const save = async () => {
    const change: DriveChange = { category: kind, job_id: personal ? null : jobId || null };
    if (manual) {
      const startedAt = start ? nyInstant(day, start) : null;
      const length = minutes === "" ? null : parseFloat(minutes);
      Object.assign(change, {
        origin: from.trim() || null, destination: to.trim() || null,
        distance_mi: miles === "" ? null : parseFloat(miles), duration_minutes: length,
        started_at: startedAt, ended_at: startedAt && length != null ? new Date(Date.parse(startedAt) + length * 60_000).toISOString() : null,
      });
    }
    const ok = await edit.run(async () => {
      const id = drive ? drive.id : await edits.addDrive(userId, day, change);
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
          <NumberField label="Time" unit="min" value={minutes} onChange={v => setMinutes(cleanNumber(v))} />
          <Field label="Start">{id => <input id={id} type="time" value={start} onChange={event => setStart(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />}</Field>
          <Field label="From">{id => <input id={id} value={from} maxLength={250} onChange={event => setFrom(event.target.value)} className={input} />}</Field>
          <Field label="To">{id => <input id={id} value={to} maxLength={250} onChange={event => setTo(event.target.value)} className={input} />}</Field>
        </Section>
      ) : drive ? (
        <Section>
          <Row label={driveTitle(drive)} detail={driveFacts(drive)} />
        </Section>
      ) : null}
      <Section footer={edit.problem ?? undefined}>
        <Field label="Kind">
          {id => (
            <select id={id} value={kind} onChange={event => setKind(event.target.value as DriveKind | "unclassified")} className={select}>
              {kind === "unclassified" ? <option value="unclassified">Not sure</option> : null}
              {Object.entries(DRIVE_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          )}
        </Field>
        {personal ? null : (
          <Field label="Job">
            {id => (
              <select id={id} value={jobId} onChange={event => setJobId(event.target.value)} className={select}>
                <option value="">No job</option>
                {jobs.map(job => <option key={job.id} value={job.id}>{route(job)}</option>)}
              </select>
            )}
          </Field>
        )}
      </Section>
    </Sheet>
  );
}
