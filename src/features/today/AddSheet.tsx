import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import { money } from "../../lib/money";
import { cleanMoney, cleanNumber, MoneyField, NumberField, Row, Section, Sheet, SwitchRow } from "../../ui";
import { costEntry, gasEntry, paymentEntry, rentalOn, rentalPaymentEntry, useOutbox, type Ledger } from "../ledger";
import { dayTotals, rentalReadyToPay, unpaidJobs } from "./totals";

export type AddKind = "toll" | "parking" | "gas" | "payment" | "rental";
const TITLES: Record<AddKind, string> = { toll: "Toll", parking: "Parking", gas: "Gas receipt", payment: "Payment received", rental: "Rental payment" };

/** What can be logged from Today. A job is logged from its quote, so that row goes there. */
export function AddSheet({ open, onClose, ledger, date, onPick, onDrives, onOtherCosts }: {
  open: boolean; onClose: () => void; ledger: Ledger; date: string; onPick: (kind: AddKind) => void; onDrives: () => void; onOtherCosts: () => void;
}) {
  const navigate = useNavigate();
  const owed = unpaidJobs(ledger.jobs, ledger).length;
  const rental = rentalOn(ledger.rentals, date);
  const toMatch = dayTotals(date, ledger).unmatched.length;
  const pick = (kind: AddKind) => {
    onClose();
    onPick(kind);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add">
      <Section>
        <Row label="Job" onClick={() => { onClose(); void navigate({ to: "/" }); }} />
        <Row label="Drives from Aximote" detail={toMatch ? toMatch + " to match" : undefined} onClick={() => { onClose(); onDrives(); }} />
      </Section>
      <Section>
        <Row label="Toll" onClick={() => pick("toll")} />
        <Row label="Parking" onClick={() => pick("parking")} />
        <Row label="Gas receipt" onClick={() => pick("gas")} />
        <Row label="Other costs" onClick={() => { onClose(); onOtherCosts(); }} />
        {owed ? <Row label="Payment received" detail={owed === 1 ? "1 job" : owed + " jobs"} onClick={() => pick("payment")} /> : null}
        {rental?.repayment_required ? <Row label="Rental payment" onClick={() => pick("rental")} /> : null}
      </Section>
    </Sheet>
  );
}

/** The form for one kind of entry. Saved to the phone first, then sent, so it works with no signal. */
export function EntrySheet({ kind, onClose, ledger, userId, date: initialDate, today, jobId: forJob, rentalId }: {
  kind: AddKind | null; onClose: () => void; ledger: Ledger; userId: string; date: string; today: string; jobId?: string; rentalId?: string;
}) {
  const outbox = useOutbox();
  const dueFor = forJob ? unpaidJobs(ledger.jobs, ledger).find(entry => entry.job.id === forJob) : undefined;
  // From a rental's own payments, the payment is for that rental, and starts at what's ready to pay.
  const forRental = rentalId ? ledger.rentals.find(row => row.id === rentalId) : undefined;
  const readyForRental = forRental ? rentalReadyToPay(forRental, today, ledger) : null;
  const [amount, setAmount] = useState(
    kind === "payment" && dueFor && dueFor.due > 0 ? String(dueFor.due)
      : kind === "rental" && readyForRental ? String(Math.round(readyForRental * 100) / 100) : "",
  );
  const [gallons, setGallons] = useState("");
  const [date, setDate] = useState(initialDate);
  const [linked, setLinked] = useState<string[]>(forJob ? [forJob] : []);
  const due = unpaidJobs(ledger.jobs, ledger);
  const [jobId, setJobId] = useState<string | null>(forJob ?? due[0]?.job.id ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  const dateId = useId();
  if (!kind) return null;
  const dayJobs = ledger.jobs.filter(job => job.business_date === date && job.status === "completed");
  const rental = forRental ?? rentalOn(ledger.rentals, date);

  const save = () => {
    const value = parseFloat(amount);
    if (!(value > 0)) return setProblem("Enter the amount.");
    if (!date || date > today) return setProblem("Pick today or an earlier day.");
    if (kind === "toll" || kind === "parking") outbox.add(costEntry({ userId, date, category: kind, amount: value, jobIds: linked }));
    else if (kind === "gas") outbox.add(gasEntry({ userId, date, amount: value, gallons: gallons === "" ? null : parseFloat(gallons) || null }));
    else if (kind === "payment") {
      if (!jobId) return setProblem("Pick the job.");
      outbox.add(paymentEntry({ userId, jobId, date, amount: value }));
    } else {
      if (!rental) return setProblem("No rental period covers that day.");
      outbox.add(rentalPaymentEntry({ userId, rentalId: rental.id, date, amount: value }));
    }
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={TITLES[kind]}
      trailing={<button type="button" onClick={save} className="min-h-tap px-2 font-semibold text-tint">Save</button>}
    >
      {kind === "payment" ? (
        <Section header="For">
          <div role="radiogroup" aria-label="Job" className="[&>*+*]:border-t [&>*+*]:border-separator/60">
            {due.map(({ job, due: owed }) => (
              <button key={job.id} type="button" role="radio" aria-checked={jobId === job.id}
                onClick={() => { setJobId(job.id); setAmount(String(owed)); }}
                className="flex min-h-tap w-full items-center gap-3 px-4 py-2 text-left">
                <span className="min-w-0 flex-1 truncate">{[job.pickup, job.destination].filter(Boolean).join(" → ") || "Job"}</span>
                <span className="text-label-2 tabular-nums">{money(owed)}</span>
                <span aria-hidden="true" className="w-5 text-tint">{jobId === job.id ? "✓" : ""}</span>
              </button>
            ))}
          </div>
        </Section>
      ) : null}
      <Section footer={problem ?? undefined}>
        <MoneyField label="Amount" value={amount} onChange={value => setAmount(cleanMoney(value))} />
        {kind === "gas" ? <NumberField label="Gallons" unit="gal" value={gallons} onChange={value => setGallons(cleanNumber(value))} /> : null}
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={dateId} className="flex-1">Date</label>
          <input id={dateId} type="date" value={date} max={today} onChange={event => setDate(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
      </Section>
      {(kind === "toll" || kind === "parking") && dayJobs.length ? (
        <Section header="For which jobs">
          {dayJobs.map(job => (
            <SwitchRow key={job.id} label={[job.pickup, job.destination].filter(Boolean).join(" → ") || "Job"} checked={linked.includes(job.id)}
              onChange={on => setLinked(current => (on ? [...current, job.id] : current.filter(id => id !== job.id)))} />
          ))}
        </Section>
      ) : null}
    </Sheet>
  );
}
