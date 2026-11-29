import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { ChevronLeft, ChevronRight, Plus, Row, Screen, Section, Segmented } from "../../ui";
import { rentalOn, todayNY, useLedger, useOutbox, withPending, type Ledger, type RentalRow } from "../ledger";
import { AddSheet, EntrySheet, type AddKind } from "./AddSheet";
import { DrivesSheet } from "./DrivesSheet";
import { rentalRecoveryRate } from "../pricing";
import { dayLabel, hoursLabel, missingLabel, rangeLabel } from "./format";
import { dateOffset, dayTotals, periodLedger, periodTotals, rentalPayments, rentalReadyToPay, unpaidJobs, workWeekDates } from "./totals";
import { useWorkWeek } from "./zmanim";

export type TodayView = "day" | "week" | "rental";
export type TodaySearch = { v?: TodayView; d?: string };

/** Take-home for the day, the work week or the rental period, always shown, with what's estimated said plainly. */
export function TodayScreen({ search, onSearch }: { search: TodaySearch; onSearch: (next: TodaySearch) => void }) {
  const ledger = useLedger();
  const outbox = useOutbox();
  const today = todayNY();
  const [adding, setAdding] = useState(false);
  const [entry, setEntry] = useState<{ kind: AddKind; key: number } | null>(null);
  const [drives, setDrives] = useState(false);
  const data = ledger.data ? withPending(ledger.data, outbox.entries) : null;
  const date = search.d ?? today;
  return (
    <>
      <TodayContent
        search={search}
        onSearch={onSearch}
        today={today}
        ledger={data}
        status={ledger.isError ? "Couldn’t load your ledger. Check your signal." : "Loading your ledger…"}
        onAdd={data ? () => setAdding(true) : undefined}
        onDrives={data ? () => setDrives(true) : undefined}
        waiting={outbox.waiting}
      />
      {data && ledger.userId ? (
        <>
          <AddSheet open={adding} onClose={() => setAdding(false)} ledger={data} date={date} onPick={kind => setEntry({ kind, key: Date.now() })} />
          <EntrySheet key={entry?.key} kind={entry?.kind ?? null} onClose={() => setEntry(null)} ledger={data} userId={ledger.userId} date={date} today={today} />
          <DrivesSheet open={drives} onClose={() => setDrives(false)} date={date} ledger={data} userId={ledger.userId} />
        </>
      ) : null}
    </>
  );
}

export function TodayContent({ search, onSearch, today, ledger, status, onAdd, onDrives, waiting = 0 }: {
  search: TodaySearch; onSearch: (next: TodaySearch) => void; today: string; ledger: Ledger | null; status?: string;
  onAdd?: () => void; onDrives?: () => void; waiting?: number;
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
          {(waiting === 1 ? "1 entry is" : waiting + " entries are") + " saved on your phone and will send when you have signal."}
        </p>
      ) : null}
      <Segmented
        label="Period"
        value={view}
        options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "rental", label: "Rental period" }]}
        onChange={value => onSearch({ v: value === "day" ? undefined : value, d: search.d })}
      />
      {ledger ? (
        view === "day" ? <DayView ledger={ledger} date={date} today={today} onDate={onDate} onDrives={onDrives} />
          : view === "week" ? <WeekView ledger={ledger} date={date} today={today} onDate={onDate} />
            : <RentalView ledger={ledger} date={date} today={today} onDate={onDate} />
      ) : (
        <p className="px-4 py-8 text-center text-label-2">{status}</p>
      )}
    </Screen>
  );
}

type ViewProps = { ledger: Ledger; date: string; today: string; onDate: (date: string) => void };

function DayView({ ledger, date, today, onDate, onDrives }: ViewProps & { onDrives?: () => void }) {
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
      <Collect due={due} />
      <Jobs ledger={ledger} jobs={day.jobs} showDates={false} />
      {onDrives ? (
        <Section footer="Your Aximote drives for the day, matched to your jobs. They fill in working time and gas.">
          <Row label="Drives" detail={day.unmatched.length ? day.unmatched.length + " to match" : day.drives.length ? day.drives.length + " saved" : undefined} onClick={onDrives} />
        </Section>
      ) : null}
      <Costs ledger={ledger} expenses={day.expenses} fuel={day.fuelCost} fuelConfirmed={day.fuelConfirmed} />
    </>
  );
}

function WeekView({ ledger, date, today, onDate }: ViewProps) {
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
        footnote={week.byDates ? "Saturday to Friday by date: Shabbos times couldn’t load." : "Saturday nightfall to Friday candle lighting."}
      />
      <Collect due={due} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates />
    </>
  );
}

function RentalView({ ledger, date, today, onDate }: ViewProps) {
  const rentals = [...ledger.rentals].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const rental = rentalOn(rentals, date) ?? [...rentals].reverse().find(row => row.starts_on <= date) ?? null;
  if (!rental) {
    return <p className="px-4 py-8 text-center text-label-2">No rental period yet. Add one in Settings.</p>;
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
      <Stepper label={(rental.vehicle_name ? rental.vehicle_name + ", " : "") + rangeLabel(rental.starts_on, last)}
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
            subtitle={(closed ? "Used for take-home. " : "") + "Aximote estimated " + money(Math.round(totals.fuelEstimate * 100) / 100) + "."} />
        }
      />
      <RentalMoney rental={rental} ledger={ledger} today={today} />
      <Collect due={due} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates />
    </>
  );
}

function carDetail(entries: { rate: number | null; minutes: number }[]): string | undefined {
  const rates = [...new Set(entries.filter(entry => entry.rate != null && entry.minutes).map(entry => entry.rate))];
  return rates.length === 1 && rates[0] != null ? money(rates[0]) + " an hour of work" : undefined;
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

function TakeHome({ takeHome, note, gross, costs, car, carDetail, hours, planned, extra, footnote }: {
  takeHome: number; note: string | null; gross: number; costs: number; car: number; carDetail?: string;
  hours: number; planned: number | null; extra?: ReactNode; footnote?: string;
}) {
  const round = (n: number) => Math.round(n * 100) / 100;
  return (
    <>
      <section className="mb-3 rounded-card bg-surface px-5 pt-5 pb-4" aria-label="Take-home">
        <p className="text-subhead text-label-2">{note ? "Estimated take-home" : "Take-home"}</p>
        <p className="mt-1 font-rounded text-[3rem] leading-none font-bold tracking-tight tabular-nums">{money(round(takeHome))}</p>
        <p className="mt-1.5 text-subhead text-label-2">
          {hoursLabel(hours) + " worked" + (planned ? " of " + hoursLabel(planned) + " planned" : "")}
          {hours > 0 ? " · " + money(round(takeHome / hours)) + " an hour" : ""}
        </p>
        {note ? <p className="mt-3 text-footnote text-label-2">{note}</p> : null}
      </section>
      <Section footer={footnote}>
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
    <Section header="Rental" footer={"The car costs " + money(rentalRecoveryRate(rental)) + " an hour of work: " + money(rental.fixed_cost) + " over " + rental.planned_hours + " planned hours."}>
      <Row label="Ready to pay" detail={money(Math.round(ready * 100) / 100)} subtitle="Cash collected, less costs and payments made" />
      <Row label="Paid so far" detail={money(paid) + " of " + money(rental.fixed_cost)} />
    </Section>
  );
}

function Collect({ due }: { due: ReturnType<typeof unpaidJobs> }) {
  if (!due.length) return null;
  const total = due.reduce((sum, entry) => sum + entry.due, 0);
  return (
    <Section header="To collect">
      {due.map(({ job, due: amount }) => (
        <Row key={job.id} label={route(job.pickup, job.destination)} subtitle={dayLabel(job.business_date)} detail={money(amount)} />
      ))}
      {due.length > 1 ? <Row label="Total" detail={money(Math.round(total * 100) / 100)} /> : null}
    </Section>
  );
}

function Jobs({ ledger, jobs, showDates }: { ledger: Ledger; jobs: Ledger["jobs"]; showDates: boolean }) {
  if (!jobs.length) return <Section header="Jobs"><Row label="No jobs" subtitle="Log a job from a quote when it’s done." /></Section>;
  const sorted = [...jobs].sort((a, b) => b.business_date.localeCompare(a.business_date) || (b.started_at ?? "").localeCompare(a.started_at ?? ""));
  return (
    <Section header={jobs.length === 1 ? "1 job" : jobs.length + " jobs"}>
      {sorted.map(job => {
        const paid = ledger.payments.filter(row => row.job_id === job.id).reduce((total, row) => total + row.amount, 0);
        const parts = [showDates ? dayLabel(job.business_date) : null, job.working_minutes != null ? hoursLabel(job.working_minutes / 60) : "No working time",
          job.fare != null && paid < job.fare ? "Due " + money(Math.round((job.fare - paid) * 100) / 100) : null].filter(Boolean);
        return <Row key={job.id} label={route(job.pickup, job.destination)} subtitle={parts.join(" · ")} detail={job.fare != null ? money(job.fare) : "No fare"} />;
      })}
    </Section>
  );
}

const CATEGORY: Record<string, string> = { toll: "Toll", parking: "Parking", fuel: "Gas", other: "Other" };

function Costs({ ledger, expenses, fuel, fuelConfirmed }: { ledger: Ledger; expenses: Ledger["expenses"]; fuel: number; fuelConfirmed: boolean }) {
  const rows = expenses.map(row => ({ id: row.id, label: CATEGORY[row.category] ?? row.category, amount: row.amount, job: ledger.jobs.find(job => job.id === row.job_id) }));
  if (!rows.length && !fuel) return null;
  return (
    <Section header="Costs">
      {fuel ? <Row label="Gas" subtitle={fuelConfirmed ? "From your receipts" : "Aximote’s estimate for the drives"} detail={money(Math.round(fuel * 100) / 100)} /> : null}
      {rows.map(row => <Row key={row.id} label={row.label} subtitle={row.job ? route(row.job.pickup, row.job.destination) : undefined} detail={money(row.amount)} />)}
    </Section>
  );
}

function route(from: string | null, to: string | null): string {
  return [from, to].filter(Boolean).join(" → ") || "Job";
}
