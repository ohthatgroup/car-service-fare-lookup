import { useState } from "react";
import { money } from "../../lib/money";
import { cleanMoney, cleanNumber, MoneyField, MoreMenu, NumberField, Row, Section, Sheet, SwitchRow, type MenuItem } from "../../ui";
import { edits, todayNY, useLedgerEdit, type ExpenseRow, type JobRow, type Ledger, type PaymentRow } from "../ledger";
import { dayLabel, hoursLabel } from "./format";
import { hasElapsedTime, isCarTrip, jobDrives } from "./totals";

export const route = (job: { pickup: string | null; destination: string | null }) => [job.pickup, job.destination].filter(Boolean).join(" → ") || "Job";
const round2 = (n: number) => Math.round(n * 100) / 100;
const minutes = (value: number | null) => (value == null ? "—" : hoursLabel(value / 60));

export const expenseJobIds = (row: ExpenseRow) => [...new Set([row.job_id, ...row.job_ids].filter((id): id is string => !!id))];
const COST: Record<string, string> = { toll: "Toll", parking: "Parking" };

export type JobAction = { kind: "payment" | "toll" | "parking"; jobId: string } | { kind: "editPayment"; payment: PaymentRow } | { kind: "editCost"; expense: ExpenseRow };

function paidState(job: JobRow, paid: number, payments: number): string {
  if (job.fare == null) return payments ? "Payment recorded" : "No fare";
  if (job.fare === 0 && !payments) return "No payment due";
  if (!payments) return "Not paid";
  return paid >= job.fare ? "Paid" : "Due " + money(round2(job.fare - paid));
}

/** One logged job: its fare, time, drives, and the money in and out for it. Edit is the one action. */
export function JobSheet({ job, ledger, userId, pending, onClose, onAction }: {
  job: JobRow; ledger: Ledger; userId: string; pending: boolean; onClose: () => void; onAction: (action: JobAction) => void;
}) {
  const [editing, setEditing] = useState(false);
  const removal = useLedgerEdit();
  const payments = ledger.payments.filter(row => row.job_id === job.id);
  const costs = ledger.expenses.filter(row => (row.category === "toll" || row.category === "parking") && expenseJobIds(row).includes(job.id));
  const drives = jobDrives(job, ledger.drives);
  const paid = payments.reduce((total, row) => total + row.amount, 0);
  const due = job.fare != null ? round2(job.fare - paid) : 0;
  const miles = drives.reduce((total, drive) => total + (drive.distance_mi ?? 0), 0);
  const remove = async () => {
    const fare = payments.length ? " and its " + money(paid) + " payment" : "";
    if (!window.confirm("Remove this job" + fare + "?")) return;
    if (await removal.run(() => edits.removeJob(job, userId))) onClose();
  };
  const items: MenuItem[] = pending ? [] : [
    ...(due > 0 ? [{ label: "Payment received", detail: money(due), onSelect: () => onAction({ kind: "payment", jobId: job.id }) }] : []),
    { label: "Toll", onSelect: () => onAction({ kind: "toll", jobId: job.id }) },
    { label: "Parking", onSelect: () => onAction({ kind: "parking", jobId: job.id }) },
    { label: "Remove job", onSelect: () => void remove() },
  ];
  return (
    <Sheet
      open
      onClose={onClose}
      closeLabel="Close"
      title={route(job)}
      trailing={pending ? undefined : (
        <>
          <button type="button" onClick={() => setEditing(true)} className="min-h-tap px-2 font-semibold text-tint">Edit</button>
          <MoreMenu items={items} below />
        </>
      )}
    >
      <section className="mb-5 rounded-card bg-surface px-5 pt-4 pb-4" aria-label="Fare">
        <p className="text-subhead text-label-2">{dayLabel(job.business_date)}</p>
        <p className="mt-1 font-rounded text-[2.75rem] leading-none font-bold tracking-tight tabular-nums">{job.fare != null ? money(job.fare) : "—"}</p>
        <p className="mt-1.5 text-subhead text-label-2">{pending ? "Waiting to send" : paidState(job, paid, payments.length)}</p>
      </section>
      <Section footer={removal.problem ?? undefined}>
        <Row label="Working time" detail={minutes(job.working_minutes)} />
        {job.driving_minutes != null ? <Row label="Driving" detail={minutes(job.driving_minutes)} /> : null}
        {job.waiting_minutes ? <Row label="Waiting" detail={minutes(job.waiting_minutes)} /> : null}
        {drives.length ? <Row label="Drives" detail={drives.length + (miles ? " · " + Math.round(miles * 10) / 10 + " mi" : "")} /> : null}
        {job.customer ? <Row label="Customer" detail={job.customer} /> : null}
      </Section>
      {payments.length || costs.length ? (
        <Section header="Money">
          {payments.map(row => (
            <Row key={row.id} label="Payment" subtitle={row.received_on ? dayLabel(row.received_on) : undefined} detail={"+" + money(row.amount)}
              onClick={pending ? undefined : () => onAction({ kind: "editPayment", payment: row })} />
          ))}
          {costs.map(row => (
            <Row key={row.id} label={COST[row.category] ?? "Cost"} subtitle={expenseJobIds(row).length > 1 ? expenseJobIds(row).length + " jobs" : undefined}
              detail={"−" + money(row.amount)} onClick={pending ? undefined : () => onAction({ kind: "editCost", expense: row })} />
          ))}
        </Section>
      ) : null}
      {editing ? <JobEditSheet job={job} ledger={ledger} hasPayment={payments.length > 0} onClose={() => setEditing(false)} /> : null}
    </Sheet>
  );
}

const text = (value: number | null | undefined) => (value == null ? "" : String(Math.round(value * 1000) / 1000));

/** Fare, driving and waiting time, and which of the day's drives were this job's. Saved through the old app's actuals call. */
export function JobEditSheet({ job, ledger, hasPayment, onClose }: { job: JobRow; ledger: Ledger; hasPayment: boolean; onClose: () => void }) {
  const edit = useLedgerEdit();
  const linked = jobDrives(job, ledger.drives).map(drive => drive.id);
  const [fare, setFare] = useState(text(job.fare));
  const [waiting, setWaiting] = useState(job.waiting_minutes ? text(job.waiting_minutes) : "");
  const [driving, setDriving] = useState(text(job.driving_minutes ?? (job.working_minutes != null ? Math.max(0, job.working_minutes - (job.waiting_minutes ?? 0)) : null)));
  const [driveIds, setDriveIds] = useState(linked);
  const [paid, setPaid] = useState(false);
  const choices = ledger.drives
    .filter(drive => isCarTrip(drive) && drive.category !== "personal" && (drive.business_date === job.business_date || linked.includes(drive.id)))
    .sort((a, b) => (a.started_at ?? "").localeCompare(b.started_at ?? ""));
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  const toggle = (id: string, on: boolean) => {
    const next = on ? [...driveIds, id] : driveIds.filter(other => other !== id);
    setDriveIds(next);
    const picked = choices.filter(drive => next.includes(drive.id));
    // The drives' own minutes become the driving time, as in the old app, when Aximote timed only the driving.
    if (picked.every(drive => drive.duration_minutes != null && !hasElapsedTime(drive))) {
      setDriving(picked.length ? text(picked.reduce((total, drive) => total + (drive.duration_minutes ?? 0), 0)) : "");
    }
  };
  const total = (parseFloat(driving) || 0) + (parseFloat(waiting) || 0);
  const save = async () => {
    const fareValue = parseFloat(fare);
    const drivingValue = parseFloat(driving);
    if (!(fareValue >= 0)) return;
    if (!(drivingValue >= 0)) return;
    const ok = await edit.run(() => edits.saveActuals(job, { fare: fareValue, driving: drivingValue, waiting: parseFloat(waiting) || 0, driveIds, paid }, ledger.rentals, todayNY()));
    if (ok) onClose();
  };
  const ready = parseFloat(fare) >= 0 && parseFloat(driving) >= 0;
  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit job"
      trailing={<button type="button" disabled={!ready || edit.busy} onClick={() => void save()} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Save</button>}
    >
      <Section>
        <MoneyField label="Fare" value={fare} onChange={value => setFare(cleanMoney(value))} />
        {!hasPayment ? <SwitchRow label="Paid" checked={paid} onChange={setPaid} /> : null}
      </Section>
      <Section footer={edit.problem ?? undefined}>
        <NumberField label="Driving" unit="min" value={driving} onChange={value => setDriving(cleanNumber(value))} />
        <NumberField label="Waiting" unit="min" value={waiting} onChange={value => setWaiting(cleanNumber(value))} />
        <Row label="Working time" detail={hoursLabel(total / 60)} />
      </Section>
      {choices.length ? (
        <Section header="Drives">
          {choices.map(drive => (
            <SwitchRow key={drive.id}
              label={[drive.started_at ? time.format(new Date(drive.started_at)) : null, [drive.origin, drive.destination].filter(Boolean).join(" → ") || null].filter(Boolean).join(" · ") || "Drive"}
              detail={[drive.distance_mi != null ? Math.round(drive.distance_mi * 10) / 10 + " mi" : null, drive.duration_minutes != null ? hoursLabel(drive.duration_minutes / 60) : null].filter(Boolean).join(" · ")}
              checked={driveIds.includes(drive.id)} onChange={on => toggle(drive.id, on)} />
          ))}
        </Section>
      ) : null}
    </Sheet>
  );
}
