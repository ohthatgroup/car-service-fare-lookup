import { useId, useState } from "react";
import { cleanMoney, DurationField, MoneyField, Section, Sheet, SuggestField, SwitchRow } from "../../ui";
import { customerNames, jobEntry, matchingCustomers, savedCustomer, workDay, useLedger, useOutbox } from "../ledger";

export type Logged = "sent" | "saved";

/** Log the job when it's done: the route and price from the quote, paid today unless switched off. */
export function LogJobSheet({ open, onClose, from, to, fare, onLogged }: {
  open: boolean; onClose: () => void; from: string; to: string; fare: number | null; onLogged: (result: Logged) => void;
}) {
  const ledger = useLedger();
  const outbox = useOutbox();
  const today = workDay();
  const [amount, setAmount] = useState(fare == null ? "" : String(fare));
  const [date, setDate] = useState(today);
  const [paid, setPaid] = useState(true);
  const [minutes, setMinutes] = useState("");
  const [customer, setCustomer] = useState("");
  const names = customerNames(ledger.data?.jobs ?? []);
  const [problem, setProblem] = useState<string | null>(null);
  const dateId = useId();

  const save = () => {
    const value = parseFloat(amount);
    if (!(value >= 0)) return setProblem("Enter the fare.");
    if (!date || date > today) return setProblem("Pick today or an earlier day.");
    if (!ledger.userId) return setProblem("Sign in again to log jobs.");
    outbox.add(jobEntry({
      userId: ledger.userId, pickup: from, destination: to, fare: value, date, paid,
      workingMinutes: minutes === "" ? null : parseFloat(minutes) || 0, customer: savedCustomer(names, customer),
    }, ledger.data?.rentals ?? []));
    onLogged(navigator.onLine ? "sent" : "saved");
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Log job"
      trailing={<button type="button" onClick={save} className="min-h-tap px-2 font-semibold text-tint">Log</button>}
    >
      <Section header={from + " → " + to} footer={problem ?? undefined}>
        <MoneyField label="Fare" value={amount} onChange={value => setAmount(cleanMoney(value))} />
        <div className="flex min-h-tap items-center gap-3 px-4">
          <label htmlFor={dateId} className="flex-1">Date</label>
          <input id={dateId} type="date" value={date} max={today} onChange={event => setDate(event.target.value)} className="bg-transparent text-right tabular-nums text-tint outline-none" />
        </div>
        <SwitchRow label={date === today ? "Paid today" : "Paid that day"} checked={paid} onChange={setPaid} />
      </Section>
      <Section>
        <DurationField label="Working time" value={minutes} onChange={setMinutes} />
        <SuggestField label="Customer" value={customer} onChange={setCustomer} placeholder="None" suggest={typed => matchingCustomers(names, typed)} />
      </Section>
    </Sheet>
  );
}
