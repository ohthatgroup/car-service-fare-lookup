import { money } from "../../lib/money";
import { Plus, Row, Section, Sheet } from "../../ui";
import type { Ledger, RentalRow } from "../ledger";
import { dayLabel, rangeLabel } from "./format";
import { expenseJobIds, route } from "./JobSheet";
import type { Layer, Open } from "./layers";
import { dateOffset, RENTAL_PAYMENT, rentalPayments } from "./totals";

type Entry = { key: string; date: string; label: string; detail?: string; amount: number; open: Layer };

const COST: Record<string, string> = { toll: "Toll", parking: "Parking", other: "Cost" };

/** Money in and out for a period, as the old app listed it: payments received, gas receipts and costs. */
export function transactions(ledger: Ledger, start: string | null, end: string | null): Entry[] {
  const inRange = (date: string | null) => !!date && (!start || date >= start) && (!end || date <= end);
  const title = (id: string | null) => {
    const job = ledger.jobs.find(row => row.id === id);
    return job ? route(job) : undefined;
  };
  const rental = (id: string | null) => ledger.rentals.find(row => row.id === id)?.vehicle_name ?? undefined;
  const entries: Entry[] = [
    ...ledger.payments.filter(row => inRange(row.received_on)).map(row => ({
      key: "p" + row.id, date: row.received_on ?? "", label: "Payment", detail: title(row.job_id), amount: row.amount, open: { kind: "payment", payment: row } as Layer,
    })),
    ...ledger.purchases.filter(row => inRange(row.business_date)).map(row => ({
      key: "g" + row.id, date: row.business_date, label: "Gas receipt", detail: row.gallons != null ? row.gallons + " gal" : undefined, amount: -row.amount,
      open: { kind: "purchase", purchase: row } as Layer,
    })),
    ...ledger.expenses.filter(row => inRange(row.business_date) && row.source !== "manual_day_fuel" && row.amount > 0).map(row => {
      const jobs = expenseJobIds(row);
      const label = row.source === RENTAL_PAYMENT ? "Rental payment" : row.source === "manual_day_other" ? "Other costs" : (COST[row.category] ?? "Cost");
      const detail = row.source === RENTAL_PAYMENT ? rental(row.notes) : jobs.length > 1 ? jobs.length + " jobs" : title(jobs[0] ?? null);
      return { key: "e" + row.id, date: row.business_date, label, detail, amount: -row.amount, open: { kind: "cost", expense: row } as Layer };
    }),
  ];
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

const signed = (amount: number) => (amount >= 0 ? "+" : "−") + money(Math.abs(amount));

export function TransactionsSheet({ title, start, end, ledger, onClose, onOpen }: {
  title: string; start: string | null; end: string | null; ledger: Ledger; onClose: () => void; onOpen: Open;
}) {
  const entries = transactions(ledger, start, end);
  const days = [...new Set(entries.map(entry => entry.date))];
  const oneDay = !!start && start === end;
  return (
    <Sheet open onClose={onClose} closeLabel="Close" title={title}>
      {!entries.length ? <p className="px-4 py-8 text-center text-label-2">No transactions</p> : null}
      {days.map(date => (
        <Section key={date} header={oneDay ? undefined : dayLabel(date)}>
          {entries.filter(entry => entry.date === date).map(entry => (
            <Row key={entry.key} label={entry.label} subtitle={entry.detail} detail={signed(entry.amount)} onClick={() => onOpen(entry.open)} />
          ))}
        </Section>
      ))}
    </Sheet>
  );
}

/** A rental's payments, newest first. Each opens to change or remove it; the one action adds a payment. */
export function RentalPaymentsSheet({ rental, ledger, today, onClose, onOpen }: {
  rental: RentalRow; ledger: Ledger; today: string; onClose: () => void; onOpen: Open;
}) {
  const rows = [...rentalPayments(rental, ledger.expenses)].sort((a, b) => b.business_date.localeCompare(a.business_date));
  const paid = rows.reduce((total, row) => total + row.amount, 0);
  return (
    <Sheet open onClose={onClose} closeLabel="Close" title={rental.vehicle_name ?? "Rental payments"}
      trailing={(
        <button type="button" aria-label="Add a payment" onClick={() => onOpen({ kind: "entry", entry: "rental", rentalId: rental.id, date: today })}
          className="grid size-10 place-items-center rounded-full bg-fill text-tint active:opacity-70">
          <Plus className="size-5" />
        </button>
      )}>
      <Section header={rangeLabel(rental.starts_on, dateOffset(rental.ends_before, -1))}>
        <Row label="Paid" detail={money(paid) + " of " + money(rental.fixed_cost)} />
      </Section>
      {rows.length ? (
        <Section header="Payments">
          {rows.map(row => <Row key={row.id} label={dayLabel(row.business_date)} detail={money(row.amount)} onClick={() => onOpen({ kind: "cost", expense: row })} />)}
        </Section>
      ) : <p className="px-4 py-8 text-center text-label-2">No payments</p>}
    </Sheet>
  );
}
