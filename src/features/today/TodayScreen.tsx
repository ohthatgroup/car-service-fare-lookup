import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { ChevronLeft, ChevronRight, Plus, Row, Screen, Section, Segmented } from "../../ui";
import { rentalOn, todayNY, useLedger, useOutbox, withPending, type DayCost, type ExpenseRow, type JobRow, type Ledger, type RentalRow } from "../ledger";
import { AddSheet, EntrySheet, type AddKind } from "./AddSheet";
import { DrivesSheet } from "./DrivesSheet";
import { CostEditSheet, DayCostSheet, PaymentEditSheet } from "./EditSheets";
import { JobSheet, route as jobRoute, type JobAction } from "./JobSheet";
import { rentalRecoveryRate } from "../pricing";
import { dayLabel, hoursLabel, missingLabel, rangeLabel } from "./format";
import { dateOffset, dayTotals, periodLedger, periodTotals, rentalPayments, rentalReadyToPay, unpaidJobs, workWeekDates } from "./totals";
import { useWorkWeek } from "./zmanim";

export type TodayView = "day" | "week" | "rental";
export type TodaySearch = { v?: TodayView; d?: string };
/** What a tap on Today opens. */
export type Target = { kind: "job"; job: JobRow } | { kind: "expense"; expense: ExpenseRow } | { kind: "gas"; date: string };

/** Take-home for the day, the work week or the rental period, always shown, with what's estimated said plainly. */
export function TodayScreen({ search, onSearch }: { search: TodaySearch; onSearch: (next: TodaySearch) => void }) {
  const ledger = useLedger();
  const outbox = useOutbox();
  const today = todayNY();
  const [adding, setAdding] = useState(false);
  const [entry, setEntry] = useState<{ kind: AddKind; key: number } | null>(null);
  const [drives, setDrives] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [action, setAction] = useState<(JobAction & { key: number }) | null>(null);
  const [dayCost, setDayCost] = useState<{ kind: DayCost; date: string } | null>(null);
  const data = ledger.data ? withPending(ledger.data, outbox.entries) : null;
  const date = search.d ?? today;
  const job = target?.kind === "job" && data ? (data.jobs.find(row => row.id === target.job.id && row.status !== "cancelled") ?? null) : null;
  const userId = ledger.userId;
  const open = (next: Target) => {
    if (next.kind === "gas") setDayCost({ kind: "fuel", date: next.date });
    else if (next.kind === "expense" && next.expense.source === "manual_day_other") setDayCost({ kind: "other", date: next.expense.business_date });
    else setTarget(next);
  };
  return (
    <>
      <TodayContent
        search={search}
        onSearch={onSearch}
        today={today}
        ledger={data}
        status={ledger.isError ? "Couldn’t load your ledger" : "Loading your ledger…"}
        onAdd={data ? () => setAdding(true) : undefined}
        onOpen={data && userId ? open : undefined}
        waiting={outbox.waiting}
      />
      {data && ledger.userId ? (
        <>
          <AddSheet open={adding} onClose={() => setAdding(false)} ledger={data} date={date} onPick={kind => setEntry({ kind, key: Date.now() })}
            onDrives={() => setDrives(true)} onOtherCosts={() => setDayCost({ kind: "other", date })} />
          <EntrySheet key={entry?.key} kind={entry?.kind ?? null} onClose={() => setEntry(null)} ledger={data} userId={ledger.userId} date={date} today={today} />
          <DrivesSheet open={drives} onClose={() => setDrives(false)} date={date} ledger={data} userId={ledger.userId} />
          {job ? (
            <JobSheet key={job.id} job={job} ledger={data} userId={ledger.userId} pending={outbox.entries.some(entry => entry.id === job.id)}
              onClose={() => setTarget(null)} onAction={next => setAction({ ...next, key: Date.now() })} />
          ) : null}
          {target?.kind === "expense" ? <CostEditSheet key={target.expense.id} expense={target.expense} ledger={data} userId={ledger.userId} onClose={() => setTarget(null)} /> : null}
          {action && (action.kind === "payment" || action.kind === "toll" || action.kind === "parking") ? (
            <EntrySheet key={action.key} kind={action.kind} jobId={action.jobId} onClose={() => setAction(null)} ledger={data} userId={ledger.userId}
              date={data.jobs.find(row => row.id === action.jobId)?.business_date ?? date} today={today} />
          ) : null}
          {action?.kind === "editPayment" ? <PaymentEditSheet key={action.key} payment={action.payment} userId={ledger.userId} today={today} onClose={() => setAction(null)} /> : null}
          {action?.kind === "editCost" ? <CostEditSheet key={action.key} expense={action.expense} ledger={data} userId={ledger.userId} onClose={() => setAction(null)} /> : null}
          {dayCost ? <DayCostSheet key={dayCost.kind + dayCost.date} kind={dayCost.kind} date={dayCost.date} ledger={data} userId={ledger.userId} onClose={() => setDayCost(null)} /> : null}
        </>
      ) : null}
    </>
  );
}

export function TodayContent({ search, onSearch, today, ledger, status, onAdd, onOpen, waiting = 0 }: {
  search: TodaySearch; onSearch: (next: TodaySearch) => void; today: string; ledger: Ledger | null; status?: string;
  onAdd?: () => void; onOpen?: (target: Target) => void; waiting?: number;
}) {
  const view = search.v ?? "day";
  const date = search.d && /^\d{4}-\d{2}-\d{2}$/.test(search.d) ? search.d : today;
  const onDate = (d: string) => onSearch({ ...search, d: d === today ? undefined : d });
  return (
    <Screen
      title="Today"
      trailing={onAdd ? (
        <button type="button" onClick={onAdd} aria-label="Add" className="glass grid size-tap place-items-center rounded-full text-tint">
          <Plus className="size-6" />
        </button>
      ) : undefined}
    >
      {waiting ? (
        <p role="status" className="mb-3 rounded-2xl bg-surface px-4 py-2.5 text-footnote text-label-2">
          {(waiting === 1 ? "1 entry" : waiting + " entries") + " waiting to send"}
        </p>
      ) : null}
      <Segmented
        label="Period"
        value={view}
        options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "rental", label: "Rental period" }]}
        onChange={value => onSearch({ v: value === "day" ? undefined : value, d: search.d })}
      />
      {ledger ? (
        view === "day" ? <DayView ledger={ledger} date={date} today={today} onDate={onDate} onOpen={onOpen} />
          : view === "week" ? <WeekView ledger={ledger} date={date} today={today} onDate={onDate} onOpen={onOpen} />
            : <RentalView ledger={ledger} date={date} today={today} onDate={onDate} onOpen={onOpen} />
      ) : (
        <p className="px-4 py-8 text-center text-label-2">{status}</p>
      )}
    </Screen>
  );
}

type ViewProps = { ledger: Ledger; date: string; today: string; onDate: (date: string) => void; onOpen?: (target: Target) => void };

function DayView({ ledger, date, today, onDate, onOpen }: ViewProps) {
  const day = dayTotals(date, ledger);
  const due = unpaidJobs(day.jobs, ledger);
  return (
    <>
      <Stepper label={date === today ? "Today, " + dayLabel(date) : dayLabel(date, { weekday: "long", month: "short", day: "numeric" })}
        onPrev={() => onDate(dateOffset(date, -1))} onNext={date < today ? () => onDate(dateOffset(date, 1)) : undefined} />
      <TakeHome
        takeHome={day.takeHome}
        note={missingLabel(day.missing, day.unmatched.length, day.drives.length > 0)}
        gross={day.gross}
        costs={day.operatingCost}
        car={day.carCost}
        carDetail={carDetail(day.carEntries)}
        hours={day.hours}
        planned={ledger.settings.dailyHours ?? null}
      />
      <Collect due={due} onOpen={onOpen} />
      <Jobs ledger={ledger} jobs={day.jobs} showDates={false} onOpen={onOpen} />
      <Costs ledger={ledger} date={date} expenses={day.expenses} fuel={day.fuelCost} fuelConfirmed={day.fuelConfirmed} onOpen={onOpen} />
    </>
  );
}

function WeekView({ ledger, date, today, onDate, onOpen }: ViewProps) {
  const week = useWorkWeek(date);
  const selected = periodLedger(week.period, ledger);
  const totals = periodTotals(selected);
  const { start, end } = workWeekDates(date);
  const due = unpaidJobs(totals.jobs, ledger);
  return (
    <>
      <Stepper label={(start <= today && today <= end ? "This week, " : "") + rangeLabel(start, end)}
        onPrev={() => onDate(dateOffset(start, -7))} onNext={end < today ? () => onDate(dateOffset(start, 7)) : undefined} />
      <TakeHome
        takeHome={totals.takeHome}
        note={missingLabel(totals.missing, totals.days.reduce((n, day) => n + day.unmatched.length, 0), totals.fuelEstimate > 0)}
        gross={totals.gross}
        costs={totals.operating}
        car={totals.carCost}
        carDetail={carDetail(totals.days.flatMap(day => day.carEntries))}
        hours={totals.hours}
        planned={ledger.settings.weeklyHours ?? null}
      />
      <Collect due={due} onOpen={onOpen} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
    </>
  );
}

function RentalView({ ledger, date, today, onDate, onOpen }: ViewProps) {
  const rentals = [...ledger.rentals].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const rental = rentalOn(rentals, date) ?? [...rentals].reverse().find(row => row.starts_on <= date) ?? null;
  if (!rental) {
    return <p className="px-4 py-8 text-center text-label-2">No rental periods</p>;
  }
  const index = rentals.indexOf(rental);
  const last = dateOffset(rental.ends_before, -1);
  const selected = periodLedger({ start: rental.starts_on, end: last }, ledger);
  const totals = periodTotals(selected);
  // Gas receipts true up the Aximote estimate once the rental period is over.
  const closed = today >= rental.ends_before && totals.receipts > 0;
  const costs = closed ? totals.operating - totals.fuelEstimate + totals.receipts : totals.operating;
  const takeHome = totals.gross - costs - totals.carCost;
  const missing = closed ? totals.missing.filter(part => part !== "fuel") : totals.missing;
  const due = unpaidJobs(totals.jobs, ledger);
  return (
    <>
      <Stepper label={rangeLabel(rental.starts_on, last)}
        onPrev={index > 0 ? () => onDate(rentals[index - 1]?.starts_on ?? date) : undefined}
        onNext={index < rentals.length - 1 ? () => onDate(rentals[index + 1]?.starts_on ?? date) : undefined} />
      <TakeHome
        takeHome={takeHome}
        note={missingLabel(missing, totals.days.reduce((n, day) => n + day.unmatched.length, 0), totals.fuelEstimate > 0)}
        gross={totals.gross}
        costs={costs}
        car={totals.carCost}
        carDetail={carDetail(totals.days.flatMap(day => day.carEntries))}
        hours={totals.hours}
        planned={rental.planned_hours}
        extra={
          <Row label="Gas receipts" detail={money(totals.receipts)}
            subtitle={"Estimate " + money(Math.round(totals.fuelEstimate * 100) / 100)} />
        }
      />
      <RentalMoney rental={rental} ledger={ledger} today={today} />
      <Collect due={due} onOpen={onOpen} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
    </>
  );
}

function carDetail(entries: { rate: number | null; minutes: number }[]): string | undefined {
  const rates = [...new Set(entries.filter(entry => entry.rate != null && entry.minutes).map(entry => entry.rate))];
  return rates.length === 1 && rates[0] != null ? money(rates[0]) + " an hour" : undefined;
}

function Stepper({ label, onPrev, onNext }: { label: string; onPrev?: () => void; onNext?: () => void }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <button type="button" aria-label="Earlier" disabled={!onPrev} onClick={onPrev} className="grid size-tap place-items-center rounded-full text-tint disabled:text-label-3">
        <ChevronLeft className="h-3.5" />
      </button>
      <p className="flex-1 text-center font-semibold" aria-live="polite">{label}</p>
      <button type="button" aria-label="Later" disabled={!onNext} onClick={onNext} className="grid size-tap place-items-center rounded-full text-tint disabled:text-label-3">
        <ChevronRight className="h-3.5" />
      </button>
    </div>
  );
}

function TakeHome({ takeHome, note, gross, costs, car, carDetail, hours, planned, extra }: {
  takeHome: number; note: string | null; gross: number; costs: number; car: number; carDetail?: string;
  hours: number; planned: number | null; extra?: ReactNode;
}) {
  const round = (n: number) => Math.round(n * 100) / 100;
  return (
    <>
      <section className="mb-3 rounded-card bg-surface px-5 pt-5 pb-4" aria-label="Take-home">
        <p className="text-subhead text-label-2">{note ? "Estimated take-home" : "Take-home"}</p>
        <p className="mt-1 font-rounded text-[3rem] leading-none font-bold tracking-tight tabular-nums">{money(round(takeHome))}</p>
        {note ? (
          <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Estimated because">
            {note.split(" · ").map(part => <li key={part} className="rounded-full bg-fill px-2.5 py-0.5 text-footnote text-label-2">{part}</li>)}
          </ul>
        ) : null}
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-separator/60 pt-3">
          <div>
            <dt className="text-footnote text-label-2">Worked</dt>
            <dd className="text-headline font-semibold tabular-nums">{hoursLabel(hours)}</dd>
            {planned ? (
              <dd className="mt-1.5 h-1 overflow-hidden rounded-full bg-fill" role="img" aria-label={"of " + hoursLabel(planned) + " planned"}>
                <span className="block h-full rounded-full bg-tint" style={{ width: Math.min(100, (hours / planned) * 100) + "%" }} />
              </dd>
            ) : null}
          </div>
          <div>
            <dt className="text-footnote text-label-2">Per hour</dt>
            <dd className="text-headline font-semibold tabular-nums">{hours > 0 ? money(round(takeHome / hours)) : "—"}</dd>
          </div>
        </dl>
      </section>
      <Section>
        <Row label="Fares" detail={money(round(gross))} />
        <Row label="Gas, tolls and parking" detail={"−" + money(round(costs))} />
        <Row label="Car" subtitle={carDetail} detail={"−" + money(round(car))} />
        {extra}
      </Section>
    </>
  );
}

function RentalMoney({ rental, ledger, today }: { rental: RentalRow; ledger: Ledger; today: string }) {
  if (!rental.repayment_required) return null;
  const paid = rentalPayments(rental, ledger.expenses).reduce((total, row) => total + row.amount, 0);
  const ready = rentalReadyToPay(rental, today, ledger) ?? 0;
  return (
    <Section header={rental.vehicle_name ?? "Rental"}>
      <Row label="Ready to pay" detail={money(Math.round(ready * 100) / 100)} />
      <Row label="Paid so far" detail={money(paid) + " of " + money(rental.fixed_cost)} />
      <Row label="Car per hour" detail={money(rentalRecoveryRate(rental))} />
    </Section>
  );
}

function Collect({ due, onOpen }: { due: ReturnType<typeof unpaidJobs>; onOpen?: (target: Target) => void }) {
  if (!due.length) return null;
  const total = due.reduce((sum, entry) => sum + entry.due, 0);
  return (
    <Section header="To collect">
      {due.map(({ job, due: amount }) => (
        <Row key={job.id} label={jobRoute(job)} subtitle={dayLabel(job.business_date)} detail={money(amount)} onClick={onOpen ? () => onOpen({ kind: "job", job }) : undefined} />
      ))}
      {due.length > 1 ? <Row label="Total" detail={money(Math.round(total * 100) / 100)} /> : null}
    </Section>
  );
}

function Jobs({ ledger, jobs, showDates, onOpen }: { ledger: Ledger; jobs: Ledger["jobs"]; showDates: boolean; onOpen?: (target: Target) => void }) {
  if (!jobs.length) return <Section header="Jobs"><Row label="No jobs" /></Section>;
  const sorted = [...jobs].sort((a, b) => b.business_date.localeCompare(a.business_date) || (b.started_at ?? "").localeCompare(a.started_at ?? ""));
  return (
    <Section header={jobs.length === 1 ? "1 job" : jobs.length + " jobs"}>
      {sorted.map(job => {
        const paid = ledger.payments.filter(row => row.job_id === job.id).reduce((total, row) => total + row.amount, 0);
        const parts = [showDates ? dayLabel(job.business_date) : null, job.working_minutes != null ? hoursLabel(job.working_minutes / 60) : "No working time",
          job.fare != null && paid < job.fare ? "Due " + money(Math.round((job.fare - paid) * 100) / 100) : null].filter(Boolean);
        return <Row key={job.id} label={jobRoute(job)} subtitle={parts.join(" · ")} detail={job.fare != null ? money(job.fare) : "No fare"}
          onClick={onOpen ? () => onOpen({ kind: "job", job }) : undefined} />;
      })}
    </Section>
  );
}

const CATEGORY: Record<string, string> = { toll: "Toll", parking: "Parking", fuel: "Gas", other: "Other" };

function Costs({ ledger, date, expenses, fuel, fuelConfirmed, onOpen }: {
  ledger: Ledger; date: string; expenses: Ledger["expenses"]; fuel: number; fuelConfirmed: boolean; onOpen?: (target: Target) => void;
}) {
  const manualFuel = ledger.expenses.some(row => row.business_date === date && row.source === "manual_day_fuel");
  if (!expenses.length && !fuel && !manualFuel) return null;
  return (
    <Section header="Costs">
      {fuel || manualFuel ? (
        <Row label="Gas" subtitle={fuelConfirmed ? undefined : "Estimate"} detail={money(Math.round(fuel * 100) / 100)}
          onClick={onOpen ? () => onOpen({ kind: "gas", date }) : undefined} />
      ) : null}
      {expenses.map(row => {
        const job = ledger.jobs.find(other => other.id === row.job_id);
        return (
          <Row key={row.id} label={CATEGORY[row.category] ?? row.category} subtitle={job ? jobRoute(job) : undefined} detail={money(row.amount)}
            onClick={onOpen ? () => onOpen({ kind: "expense", expense: row }) : undefined} />
        );
      })}
    </Section>
  );
}

