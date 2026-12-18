import { useId, useState } from "react";
import { cleanMoney, cleanNumber, MoneyField, MoreMenu, NumberField, Section, Sheet, SwitchRow } from "../../ui";
import { DAY_COST, edits, todayNY, useLedgerEdit, workDay, type DayCost, type ExpenseRow, type Ledger, type PaymentRow, type PurchaseRow } from "../ledger";
import { expenseJobIds, route } from "./JobSheet";

const SaveButton = ({ ready, busy, onSave }: { ready: boolean; busy: boolean; onSave: () => void }) => (
  <button type="button" disabled={!ready || busy} onClick={onSave} className="min-h-tap px-2 font-semibold text-tint disabled:text-label-3">Save</button>
);

function DateRow({ value, max, onChange }: { value: string; max: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-h-tap items-center gap-3 px-4">
      <label htmlFor={id} className="flex-1">Date</label>
      <input id={id} type="date" value={value} max={max} onChange={event => onChange(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
    </div>
  );
}

/** Removing asks first: nothing on these screens can be put back. */
const confirmed = (what: string) => window.confirm("Remove this " + what + "?");

/** A payment received: its amount and day. */
export function PaymentEditSheet({ payment, userId, today, onClose }: { payment: PaymentRow; userId: string; today: string; onClose: () => void }) {
  const edit = useLedgerEdit();
  const [amount, setAmount] = useState(String(payment.amount));
  const [date, setDate] = useState(payment.received_on ?? today);
  const value = parseFloat(amount);
  const ready = value > 0 && !!date && date <= today;
  const save = async () => { if (await edit.run(() => edits.updatePayment(payment.id, userId, { amount: value, received_on: date }))) onClose(); };
  const remove = async () => { if (confirmed("payment") && (await edit.run(() => edits.removePayment(payment.id, userId)))) onClose(); };
  return (
    <Sheet open onClose={onClose} title="Payment"
      trailing={<><SaveButton ready={ready} busy={edit.busy} onSave={() => void save()} /><MoreMenu below items={[{ label: "Remove payment", onSelect: () => void remove() }]} /></>}>
      <Section footer={edit.problem ?? undefined}>
        <MoneyField label="Amount" value={amount} onChange={v => setAmount(cleanMoney(v))} />
        <DateRow value={date} max={today} onChange={setDate} />
      </Section>
    </Sheet>
  );
}

const COST_TITLE: Record<string, string> = { toll: "Toll", parking: "Parking", charging: "Charging", other: "Cost" };

/** A toll, parking, other cost or rental payment: its amount, and for tolls and parking the jobs it was for. */
export function CostEditSheet({ expense, ledger, userId, today, onClose }: { expense: ExpenseRow; ledger: Ledger; userId: string; today: string; onClose: () => void }) {
  const edit = useLedgerEdit();
  const [amount, setAmount] = useState(String(expense.amount));
  const [linked, setLinked] = useState(expenseJobIds(expense));
  const [date, setDate] = useState(expense.business_date);
  const rental = expense.source === "rental_payment";
  const links = expense.category === "toll" || expense.category === "parking";
  const jobs = ledger.jobs.filter(job => job.status === "completed" && (job.business_date === expense.business_date || linked.includes(job.id)));
  const value = parseFloat(amount);
  const title = rental ? "Rental payment" : (COST_TITLE[expense.category] ?? "Cost");
  const save = async () => {
    if (await edit.run(() => edits.updateExpense(expense, userId, { amount: value, ...(links ? { jobIds: linked } : {}), ...(rental ? { date } : {}) }))) onClose();
  };
  const remove = async () => { if (confirmed(title.toLowerCase()) && (await edit.run(() => edits.removeExpense(expense.id, userId)))) onClose(); };
  return (
    <Sheet open onClose={onClose} title={title}
      trailing={<><SaveButton ready={rental ? value > 0 && date <= today : value >= 0} busy={edit.busy} onSave={() => void save()} /><MoreMenu below items={[{ label: "Remove " + title.toLowerCase(), onSelect: () => void remove() }]} /></>}>
      <Section footer={edit.problem ?? undefined}>
        <MoneyField label="Amount" value={amount} onChange={v => setAmount(cleanMoney(v))} />
        {rental ? <DateRow value={date} max={today} onChange={setDate} /> : null}
      </Section>
      {links && jobs.length ? (
        <Section header="For which jobs">
          {jobs.map(job => (
            <SwitchRow key={job.id} label={route(job)} checked={linked.includes(job.id)}
              onChange={on => setLinked(current => (on ? [...current, job.id] : current.filter(id => id !== job.id)))} />
          ))}
        </Section>
      ) : null}
    </Sheet>
  );
}

const DAY_TITLE: Record<DayCost, string> = { fuel: "Gas used", other: "Other costs" };

/** One amount for the day: the gas actually used (instead of Aximote's estimate) or other costs. */
export function DayCostSheet({ kind, date, ledger, userId, onClose }: { kind: DayCost; date: string; ledger: Ledger; userId: string; onClose: () => void }) {
  const edit = useLedgerEdit();
  const existing = ledger.expenses.find(row => row.business_date === date && row.source === DAY_COST[kind]);
  const [amount, setAmount] = useState(existing ? String(existing.amount) : "");
  const value = parseFloat(amount);
  const save = async () => { if (await edit.run(() => edits.setDayCost(userId, date, kind, value))) onClose(); };
  const remove = async () => {
    if (existing && confirmed(kind === "fuel" ? "amount" : "cost") && (await edit.run(() => edits.removeExpense(existing.id, userId)))) onClose();
  };
  return (
    <Sheet open onClose={onClose} title={DAY_TITLE[kind]}
      trailing={<><SaveButton ready={value >= 0} busy={edit.busy} onSave={() => void save()} />{existing ? <MoreMenu below items={[{ label: kind === "fuel" ? "Use the estimate" : "Remove", onSelect: () => void remove() }]} /> : null}</>}>
      <Section footer={edit.problem ?? undefined}>
        <MoneyField label="Amount" value={amount} onChange={v => setAmount(cleanMoney(v))} />
      </Section>
    </Sheet>
  );
}

/** A gas receipt: what was paid, gallons and the day. */
export function PurchaseEditSheet({ purchase, userId, today, onClose }: { purchase: PurchaseRow; userId: string; today: string; onClose: () => void }) {
  const edit = useLedgerEdit();
  const [amount, setAmount] = useState(String(purchase.amount));
  const [gallons, setGallons] = useState(purchase.gallons != null ? String(purchase.gallons) : "");
  const [date, setDate] = useState(purchase.business_date);
  const value = parseFloat(amount);
  const ready = value > 0 && !!date && date <= today;
  const save = async () => {
    // A receipt with its time stays on its calendar date (the database keeps it there) unless it moves to another day, which drops the time.
    const timed = purchase.purchased_at && workDay(new Date(purchase.purchased_at)) === date;
    const day = timed && purchase.purchased_at ? { business_date: todayNY(new Date(purchase.purchased_at)) } : { business_date: date, ...(purchase.purchased_at ? { purchased_at: null } : {}) };
    if (await edit.run(() => edits.updatePurchase(purchase.id, userId, { amount: value, gallons: gallons === "" ? null : parseFloat(gallons) || null, ...day }))) onClose();
  };
  const remove = async () => { if (confirmed("gas receipt") && (await edit.run(() => edits.removePurchase(purchase.id, userId)))) onClose(); };
  return (
    <Sheet open onClose={onClose} title="Gas receipt"
      trailing={<><SaveButton ready={ready} busy={edit.busy} onSave={() => void save()} /><MoreMenu below items={[{ label: "Remove gas receipt", onSelect: () => void remove() }]} /></>}>
      <Section footer={edit.problem ?? undefined}>
        <MoneyField label="Amount" value={amount} onChange={v => setAmount(cleanMoney(v))} />
        <NumberField label="Gallons" unit="gal" value={gallons} onChange={v => setGallons(cleanNumber(v))} />
        <DateRow value={date} max={today} onChange={setDate} />
      </Section>
    </Sheet>
  );
}
