import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { money } from "../../lib/money";
import { cleanMoney, DurationField, MoneyField, MoreMenu, Row, Section, Segmented, Sheet, SuggestField, SwitchRow, type MenuItem } from "../../ui";
import { customerNames, edits, matchingCustomers, savedCustomer, workDay, useLedgerEdit, useSaveSettings, type ExpenseRow, type JobRow, type Ledger, type PaymentRow } from "../ledger";
import { driveLabel, fetchJobRide, nyTimeLabel, type Ride } from "../rides";
import { driveGas, jobBreakdown, sourceLabel } from "./breakdown";
import { clockLabel, dayLabel, driveFacts, driveTitle, hoursLabel } from "./format";
import { isCarTrip, jobDrives } from "./totals";

import { route } from "./reportFields";
export { route, expenseJobIds } from "./reportFields";
const round2 = (n: number) => Math.round(n * 100) / 100;
const minutes = (value: number | null) => (value == null ? "—" : hoursLabel(value / 60));

export type JobAction = { kind: "payment" | "toll" | "parking"; jobId: string } | { kind: "editPayment"; payment: PaymentRow } | { kind: "editCost"; expense: ExpenseRow };

function paidState(job: JobRow, paid: number, payments: number): string {
  if (job.fare == null) return payments ? "Payment recorded" : "No fare";
  if (job.fare === 0 && !payments) return "No payment due";
  if (!payments) return "Not paid";
  return paid >= job.fare ? "Paid" : "Due " + money(round2(job.fare - paid));
}

/** "Zelle · Fri, Dec 4, 2:45 PM": how and when a payment came in. */
function paymentFacts(row: PaymentRow): string {
  const day = row.received_on ? dayLabel(row.received_on) : null;
  const when = day && row.received_at ? day + ", " + clockLabel(row.received_at) : day;
  return [row.method, when].filter(Boolean).join(" · ");
}

/** The ride the job was planned as: when to leave, the places in order, the drive and its tolls. */
function PlannedRideSheet({ ride, onClose }: { ride: Ride; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Planned ride">
      <Section>
        {ride.leaveAt ? <Row label="Leave" detail={nyTimeLabel(ride.leaveAt)} /> : null}
        {ride.firstStopAt ? <Row label="First stop" detail={nyTimeLabel(ride.firstStopAt)} /> : null}
        {ride.legs?.length ? <Row label="Drive" detail={driveLabel(ride.legs)} /> : null}
        {ride.tolls != null ? <Row label="Tolls" detail={money(ride.tolls)} /> : null}
      </Section>
      <Section>
        <Row label="Start" detail={ride.start} />
        {ride.stops.map((stop, index) => <Row key={index} label={"Stop " + (index + 1)} detail={stop} />)}
        <Row label="End" detail={ride.end} />
      </Section>
    </Sheet>
  );
}

/** One logged job: its fare, time, drives, and the money in and out for it. Edit is the one action. */
export function JobSheet({ job, ledger, userId, pending, onClose, onAction }: {
  job: JobRow; ledger: Ledger; userId: string; pending: boolean; onClose: () => void; onAction: (action: JobAction) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<"notes" | "ride" | null>(null);
  const ride = useQuery({ queryKey: ["jobRide", job.id], queryFn: () => fetchJobRide(job.id), enabled: !pending, staleTime: 5 * 60 * 1000 }).data ?? null;
  const notes = job.notes?.trim() || null;
  const removal = useLedgerEdit();
  const payments = ledger.payments.filter(row => row.job_id === job.id);
  const drives = jobDrives(job, ledger.drives);
  const saveSettings = useSaveSettings();
  const [countCar, setCountCar] = useState(ledger.settings.jobCarTime ?? true);
  const breakdown = jobBreakdown(job, ledger, countCar);
  const pickCount = (value: "money" | "car") => {
    setCountCar(value === "car");
    void saveSettings({ jobCarTime: value === "car" }).catch(() => undefined);
  };
  const paid = payments.reduce((total, row) => total + row.amount, 0);
  const due = job.fare != null ? round2(job.fare - paid) : 0;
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
      {job.fare != null ? (
        <Section header="Breakdown">
          <Segmented label="Count" value={countCar ? "car" : "money"} onChange={pickCount}
            options={[{ value: "money", label: "Money out" }, { value: "car", label: "Money out and car time" }]} />
          <Row label="Fare" detail={money(breakdown.fare)} />
          {breakdown.costs.map(line => (
            <Row key={line.expense.id} label={line.label} subtitle={line.jobs > 1 ? line.jobs + " jobs" : undefined}
              detail={"−" + money(line.amount)} onClick={pending ? undefined : () => onAction({ kind: "editCost", expense: line.expense })} />
          ))}
          {breakdown.gas != null ? <Row label="Gas" detail={"−" + money(breakdown.gas)} /> : null}
          {countCar && breakdown.carRate != null ? (
            <Row label="Car time" subtitle={hoursLabel(breakdown.carHours) + " × " + money(breakdown.carRate)} detail={"−" + money(breakdown.carCost)} />
          ) : null}
          <Row label={<span className="font-semibold">You keep</span>}
            detail={<span className="font-semibold text-label">{(breakdown.keep < 0 ? "−" : "") + money(Math.abs(breakdown.keep))}</span>} />
        </Section>
      ) : null}
      <Section footer={removal.problem ?? undefined}>
        {job.started_at ? <Row label="Started" detail={clockLabel(job.started_at)} /> : null}
        {job.ended_at ? <Row label="Ended" detail={clockLabel(job.ended_at)} /> : null}
        <Row label="Working time" detail={minutes(job.working_minutes)} />
        {job.driving_minutes != null ? <Row label="Driving" detail={minutes(job.driving_minutes)} /> : null}
        {job.waiting_minutes ? <Row label="Waiting" detail={minutes(job.waiting_minutes)} /> : null}
        {job.customer ? <Row label="Customer" detail={job.customer} /> : null}
        {sourceLabel(job.source) ? <Row label="Logged from" detail={sourceLabel(job.source)} /> : null}
      </Section>
      {notes || ride ? (
        <Section>
          {ride ? <Row label="Planned ride" detail={ride.leaveAt ? "Leave " + nyTimeLabel(ride.leaveAt) : undefined} onClick={() => setOpen("ride")} /> : null}
          {notes ? <Row label="Notes" onClick={() => setOpen("notes")} /> : null}
        </Section>
      ) : null}
      {drives.length ? (
        <Section header="Drives">
          {drives.map(drive => {
            const gas = driveGas(drive, ledger);
            return <Row key={drive.id} label={driveTitle(drive)} subtitle={driveFacts(drive) || undefined} detail={gas != null ? "Gas " + money(gas) : undefined} />;
          })}
        </Section>
      ) : null}
      {payments.length ? (
        <Section header="Money">
          {payments.map(row => (
            <Row key={row.id} label="Payment" subtitle={paymentFacts(row) || undefined} detail={"+" + money(row.amount)}
              onClick={pending ? undefined : () => onAction({ kind: "editPayment", payment: row })} />
          ))}
        </Section>
      ) : null}
      {open === "notes" && notes ? (
        <Sheet open onClose={() => setOpen(null)} title="Notes">
          <section className="mb-7 rounded-card bg-surface px-4 py-3 whitespace-pre-wrap wrap-anywhere">{notes}</section>
        </Sheet>
      ) : null}
      {open === "ride" && ride ? <PlannedRideSheet ride={ride} onClose={() => setOpen(null)} /> : null}
      {editing ? <JobEditSheet job={job} ledger={ledger} userId={userId} hasPayment={payments.length > 0} onClose={() => setEditing(false)} /> : null}
    </Sheet>
  );
}

const text = (value: number | null | undefined) => (value == null ? "" : String(Math.round(value * 1000) / 1000));

/** Fare, driving and waiting time, which of the day's drives were this job's, and who it was for. Saved through the old app's actuals call. */
export function JobEditSheet({ job, ledger, userId, hasPayment, onClose }: { job: JobRow; ledger: Ledger; userId: string; hasPayment: boolean; onClose: () => void }) {
  const edit = useLedgerEdit();
  const names = customerNames(ledger.jobs);
  const [customer, setCustomer] = useState(job.customer ?? "");
  const linked = jobDrives(job, ledger.drives).map(drive => drive.id);
  const [fare, setFare] = useState(text(job.fare));
  const [waiting, setWaiting] = useState(job.waiting_minutes ? text(job.waiting_minutes) : "");
  const [driving, setDriving] = useState(text(job.driving_minutes ?? (job.working_minutes != null ? Math.max(0, job.working_minutes - (job.waiting_minutes ?? 0)) : null)));
  const [driveIds, setDriveIds] = useState(linked);
  const [paid, setPaid] = useState(false);
  const choices = ledger.drives
    .filter(drive => isCarTrip(drive) && drive.category !== "personal" && (drive.business_date === job.business_date || linked.includes(drive.id)))
    .sort((a, b) => (a.started_at ?? "").localeCompare(b.started_at ?? ""));
  const toggle = (id: string, on: boolean) => {
    const next = on ? [...driveIds, id] : driveIds.filter(other => other !== id);
    setDriveIds(next);
    const picked = choices.filter(drive => next.includes(drive.id));
    // The drives' own minutes, added up, become the driving time whenever every drive has them, as when matching.
    if (picked.every(drive => drive.duration_minutes != null)) {
      setDriving(picked.length ? text(picked.reduce((total, drive) => total + (drive.duration_minutes ?? 0), 0)) : "");
    }
  };
  const total = (parseFloat(driving) || 0) + (parseFloat(waiting) || 0);
  const save = async () => {
    const fareValue = parseFloat(fare);
    const drivingValue = parseFloat(driving);
    if (!(fareValue >= 0)) return;
    if (!(drivingValue >= 0)) return;
    const who = savedCustomer(names, customer);
    const ok = await edit.run(async () => {
      await edits.saveActuals(job, { fare: fareValue, driving: drivingValue, waiting: parseFloat(waiting) || 0, driveIds, paid }, ledger.rentals, workDay());
      if (who !== (job.customer || null)) await edits.setCustomer(job, userId, who);
    });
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
        <SuggestField label="Customer" value={customer} onChange={setCustomer} placeholder="None" suggest={typed => matchingCustomers(names, typed)} />
      </Section>
      <Section footer={edit.problem ?? undefined}>
        <DurationField label="Driving" value={driving} onChange={setDriving} />
        <DurationField label="Waiting" value={waiting} onChange={setWaiting} />
        <Row label="Working time" detail={hoursLabel(total / 60)} />
      </Section>
      {choices.length ? (
        <Section header="Drives">
          {choices.map(drive => (
            <SwitchRow key={drive.id} label={driveTitle(drive)} subtitle={driveFacts(drive)}
              checked={driveIds.includes(drive.id)} onChange={on => toggle(drive.id, on)} />
          ))}
        </Section>
      ) : null}
    </Sheet>
  );
}
