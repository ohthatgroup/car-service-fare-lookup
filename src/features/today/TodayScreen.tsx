import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { ChevronLeft, ChevronRight, Plus, PullDown, Row, Screen, Section } from "../../ui";
import { rentalOn, todayNY, useLedger, useOutbox, withPending, type Ledger, type RentalRow } from "../ledger";
import { AddSheet, EntrySheet } from "./AddSheet";
import { closeoutState } from "./closeout";
import { CloseoutSheet } from "./CloseoutSheet";
import { DriveEditSheet } from "./DriveEditSheet";
import { DrivesSheet } from "./DrivesSheet";
import { CostEditSheet, DayCostSheet, PaymentEditSheet, PurchaseEditSheet } from "./EditSheets";
import { JobSheet, route as jobRoute } from "./JobSheet";
import { normalize, type Layer, type Open } from "./layers";
import { RentalPaymentsSheet, transactions, TransactionsSheet } from "./TransactionsSheet";
import { rentalRecoveryRate } from "../pricing";
import { dayLabel, hoursLabel, missingLabel, rangeLabel } from "./format";
import { dateOffset, dayTotals, periodLedger, periodTotals, rentalPayments, unpaidJobs, workWeekDates } from "./totals";
import { useWorkWeek } from "./zmanim";
import { CollectCard, layoutFromAddress, LayoutContext, MoneyPair, RentalProgress, StoryHero, TilesHero, useLayout } from "./layouts";

export type TodayView = "day" | "week" | "month" | "rental" | "all";
export type TodaySearch = { v?: TodayView; d?: string };
/** What a tap on Today opens. */
export type Target = Layer;

/** Take-home for the day, the work week, the month, the rental period or all time, always shown, with what's estimated said plainly. */
export function TodayScreen({ search, onSearch }: { search: TodaySearch; onSearch: (next: TodaySearch) => void }) {
  const ledger = useLedger();
  const outbox = useOutbox();
  const today = todayNY();
  const [adding, setAdding] = useState(false);
  const [layers, setLayers] = useState<(Layer & { key: number })[]>([]);
  const data = ledger.data ? withPending(ledger.data, outbox.entries) : null;
  const date = search.d ?? today;
  const userId = ledger.userId;
  const open: Open = layer => setLayers(current => [...current, { ...normalize(layer), key: Date.now() + Math.random() }]);
  const close = (key: number) => setLayers(current => current.filter(layer => layer.key !== key));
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
      {data && userId ? (
        <>
          <AddSheet open={adding} onClose={() => setAdding(false)} ledger={data} date={date} onPick={entry => open({ kind: "entry", entry, date })}
            onDrives={() => open({ kind: "drives", date })} onOtherCosts={() => open({ kind: "dayCost", cost: "other", date })} />
          {layers.map(layer => (
            <LayerSheet key={layer.key} layer={layer} ledger={data} userId={userId} today={today} pendingIds={outbox.entries.map(entry => entry.id)}
              onClose={() => close(layer.key)} onOpen={open} />
          ))}
        </>
      ) : null}
    </>
  );
}

function LayerSheet({ layer, ledger, userId, today, pendingIds, onClose, onOpen }: {
  layer: Layer; ledger: Ledger; userId: string; today: string; pendingIds: string[]; onClose: () => void; onOpen: Open;
}) {
  switch (layer.kind) {
    case "job": {
      const job = ledger.jobs.find(row => row.id === layer.id && row.status !== "cancelled");
      if (!job) return null;
      return (
        <JobSheet job={job} ledger={ledger} userId={userId} pending={pendingIds.includes(job.id)} onClose={onClose}
          onAction={action => onOpen(
            action.kind === "editPayment" ? { kind: "payment", payment: action.payment }
              : action.kind === "editCost" ? { kind: "cost", expense: action.expense }
                : { kind: "entry", entry: action.kind, jobId: action.jobId, date: job.business_date },
          )} />
      );
    }
    case "entry":
      return <EntrySheet kind={layer.entry} jobId={layer.jobId} rentalId={layer.rentalId} onClose={onClose} ledger={ledger} userId={userId} date={layer.date} today={today} />;
    case "payment":
      return <PaymentEditSheet payment={layer.payment} userId={userId} today={today} onClose={onClose} />;
    case "cost":
      return <CostEditSheet expense={layer.expense} ledger={ledger} userId={userId} today={today} onClose={onClose} />;
    case "dayCost":
      return <DayCostSheet kind={layer.cost} date={layer.date} ledger={ledger} userId={userId} onClose={onClose} />;
    case "purchase":
      return <PurchaseEditSheet purchase={layer.purchase} userId={userId} today={today} onClose={onClose} />;
    case "drive":
      return <DriveEditSheet drive={layer.drive} date={layer.date} ledger={ledger} userId={userId} onClose={onClose} />;
    case "drives":
      return <DrivesSheet open onClose={onClose} date={layer.date} ledger={ledger} userId={userId} />;
    case "closeout":
      return <CloseoutSheet date={layer.date} ledger={ledger} userId={userId} onClose={onClose} onOpen={onOpen} />;
    case "transactions":
      return <TransactionsSheet title={layer.title} start={layer.start} end={layer.end} ledger={ledger} onClose={onClose} onOpen={onOpen} />;
    case "rentalPayments": {
      const rental = ledger.rentals.find(row => row.id === layer.rentalId);
      return rental ? <RentalPaymentsSheet rental={rental} ledger={ledger} today={today} onClose={onClose} onOpen={onOpen} /> : null;
    }
  }
}

export function TodayContent({ search, onSearch, today, ledger, status, onAdd, onOpen, waiting = 0 }: {
  search: TodaySearch; onSearch: (next: TodaySearch) => void; today: string; ledger: Ledger | null; status?: string;
  onAdd?: () => void; onOpen?: (target: Target) => void; waiting?: number;
}) {
  const view = search.v ?? "day";
  const date = search.d && /^\d{4}-\d{2}-\d{2}$/.test(search.d) ? search.d : today;
  const onDate = (d: string) => onSearch({ ...search, d: d === today ? undefined : d });
  // The period is chosen from the title of the period shown, so the five choices stay out of sight until wanted.
  const period = (title: string) => (
    <PullDown label="Period" title={title} value={view} options={PERIODS} onChange={value => onSearch({ v: value === "day" ? undefined : value, d: search.d })} />
  );
  const props = ledger ? { ledger, date, today, onDate, onOpen, period } : null;
  return (
    <LayoutContext.Provider value={layoutFromAddress()}>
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
      {props ? (
        view === "day" ? <DayView {...props} />
          : view === "week" ? <WeekView {...props} />
            : view === "month" ? <MonthView {...props} />
              : view === "rental" ? <RentalView {...props} />
                : <AllView {...props} />
      ) : (
        <p className="px-4 py-8 text-center text-label-2">{status}</p>
      )}
    </Screen>
    </LayoutContext.Provider>
  );
}

type ViewProps = { ledger: Ledger; date: string; today: string; onDate: (date: string) => void; onOpen?: (target: Target) => void; period: (title: string) => ReactNode };

const PERIODS = [
  { value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "rental", label: "Rental" }, { value: "all", label: "All" },
] as const;

function DayView({ ledger, date, today, onDate, onOpen, period }: ViewProps) {
  const day = dayTotals(date, ledger);
  const due = unpaidJobs(day.jobs, ledger);
  return (
    <>
      <Stepper period={period} title={date === today ? "Today, " + dayLabel(date) : dayLabel(date, { weekday: "long", month: "short", day: "numeric" })}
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
      <More ledger={ledger} title={dayLabel(date)} start={date} end={date} onOpen={onOpen}
        closeout={day.recordedWork && date <= today ? closeoutState(date, ledger).state : null} date={date} />
    </>
  );
}

function WeekView({ ledger, date, today, onDate, onOpen, period }: ViewProps) {
  const week = useWorkWeek(date);
  const selected = periodLedger(week.period, ledger);
  const totals = periodTotals(selected);
  const { start, end } = workWeekDates(date);
  const due = unpaidJobs(totals.jobs, ledger);
  return (
    <>
      <Stepper period={period} title={(start <= today && today <= end ? "This week, " : "") + rangeLabel(start, end)}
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
      <Money ledger={ledger} jobs={totals.jobs} start={start} end={end} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
      <More ledger={ledger} title={rangeLabel(start, end)} start={start} end={end} onOpen={onOpen} />
    </>
  );
}

/** A calendar month, as the old Money screen's month periods. */
function MonthView({ ledger, date, today, onDate, onOpen, period }: ViewProps) {
  const start = date.slice(0, 8) + "01";
  const end = dateOffset(dateOffset(start, 32).slice(0, 8) + "01", -1);
  const totals = periodTotals(periodLedger({ start, end }, ledger));
  const due = unpaidJobs(totals.jobs, ledger);
  const name = dayLabel(start, { month: "long", year: "numeric" });
  const current = start <= today && today <= end;
  // The plan is the planned hours of the rental periods the month touches, as the old app's periods did.
  const planned = ledger.rentals.filter(rental => rental.starts_on <= end && rental.ends_before > start).reduce((total, rental) => total + rental.planned_hours, 0);
  return (
    <>
      <Stepper period={period} title={current ? "This month, " + dayLabel(start, { month: "long" }) : name}
        onPrev={() => onDate(dateOffset(start, -1).slice(0, 8) + "01")} onNext={end < today ? () => onDate(dateOffset(end, 1)) : undefined} />
      <TakeHome
        takeHome={totals.takeHome}
        note={missingLabel(totals.missing, totals.days.reduce((n, day) => n + day.unmatched.length, 0), totals.fuelEstimate > 0)}
        gross={totals.gross}
        costs={totals.operating}
        car={totals.carCost}
        carDetail={carDetail(totals.days.flatMap(day => day.carEntries))}
        hours={totals.hours}
        planned={planned || null}
      />
      <Collect due={due} onOpen={onOpen} />
      <Money ledger={ledger} jobs={totals.jobs} start={start} end={end} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
      <More ledger={ledger} title={name} start={start} end={end} onOpen={onOpen} />
    </>
  );
}

/** Everything in the ledger. The plan is every rental period's planned hours. */
function AllView({ ledger, onOpen, period }: ViewProps) {
  const totals = periodTotals(periodLedger({ start: null, end: null }, ledger));
  const due = unpaidJobs(totals.jobs, ledger);
  const planned = ledger.rentals.reduce((total, rental) => total + rental.planned_hours, 0);
  return (
    <>
      <Stepper period={period} title="All time" />
      <TakeHome
        takeHome={totals.takeHome}
        note={missingLabel(totals.missing, totals.days.reduce((n, day) => n + day.unmatched.length, 0), totals.fuelEstimate > 0)}
        gross={totals.gross}
        costs={totals.operating}
        car={totals.carCost}
        carDetail={carDetail(totals.days.flatMap(day => day.carEntries))}
        hours={totals.hours}
        planned={planned || null}
      />
      <Collect due={due} onOpen={onOpen} />
      <Money ledger={ledger} jobs={totals.jobs} start={null} end={null} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
      <More ledger={ledger} title="All transactions" start={null} end={null} onOpen={onOpen} />
    </>
  );
}

function RentalView({ ledger, date, today, onDate, onOpen, period }: ViewProps) {
  const rentals = [...ledger.rentals].sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const rental = rentalOn(rentals, date) ?? [...rentals].reverse().find(row => row.starts_on <= date) ?? null;
  if (!rental) {
    return (
      <>
        <Stepper period={period} title="Rental" />
        <p className="px-4 py-8 text-center text-label-2">No rental periods</p>
      </>
    );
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
      <Stepper period={period} title={rangeLabel(rental.starts_on, last)}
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
      <RentalMoney rental={rental} ledger={ledger} recovered={totals.carCost} onOpen={onOpen} />
      <Collect due={due} onOpen={onOpen} />
      <Money ledger={ledger} jobs={totals.jobs} start={rental.starts_on} end={last} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
      <More ledger={ledger} title={rangeLabel(rental.starts_on, last)} start={rental.starts_on} end={last} onOpen={onOpen} />
    </>
  );
}

function carDetail(entries: { rate: number | null; minutes: number }[]): string | undefined {
  const rates = [...new Set(entries.filter(entry => entry.rate != null && entry.minutes).map(entry => entry.rate))];
  return rates.length === 1 && rates[0] != null ? money(rates[0]) + " an hour" : undefined;
}

function Stepper({ title, period, onPrev, onNext }: { title: string; period: ViewProps["period"]; onPrev?: () => void; onNext?: () => void }) {
  const arrows = !!(onPrev || onNext);
  return (
    <div className="mb-3 flex items-center">
      <button type="button" aria-label="Earlier" disabled={!onPrev} onClick={onPrev} className={"grid size-tap shrink-0 place-items-center rounded-full text-tint disabled:text-label-3" + (arrows ? "" : " invisible")}>
        <ChevronLeft className="h-3.5" />
      </button>
      <div className="flex min-w-0 flex-1 justify-center">{period(title)}</div>
      <button type="button" aria-label="Later" disabled={!onNext} onClick={onNext} className={"grid size-tap shrink-0 place-items-center rounded-full text-tint disabled:text-label-3" + (arrows ? "" : " invisible")}>
        <ChevronRight className="h-3.5" />
      </button>
    </div>
  );
}

function TakeHome({ takeHome, note, gross, costs, car, carDetail, hours, planned, extra }: {
  takeHome: number; note: string | null; gross: number; costs: number; car: number; carDetail?: string;
  hours: number; planned: number | null; extra?: ReactNode;
}) {
  const layout = useLayout();
  const round = (n: number) => Math.round(n * 100) / 100;
  if (layout === "story") return <StoryHero {...{ takeHome, note, gross, costs, car, carDetail, hours, planned, extra }} />;
  if (layout === "tiles") return <TilesHero {...{ takeHome, note, gross, costs, car, carDetail, hours, planned, extra }} />;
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

/** The rental: what the car has recovered at its hourly cost, what's been paid, and the hourly cost itself. */
function RentalMoney({ rental, ledger, recovered, onOpen }: { rental: RentalRow; ledger: Ledger; recovered: number; onOpen?: Open }) {
  const layout = useLayout();
  if (!rental.repayment_required) return null;
  const paid = rentalPayments(rental, ledger.expenses).reduce((total, row) => total + row.amount, 0);
  if (layout !== "list") {
    return <RentalProgress name={rental.vehicle_name ?? "Rental"} recovered={recovered} paid={paid} total={rental.fixed_cost} perHour={rentalRecoveryRate(rental)}
      onOpen={onOpen ? () => onOpen({ kind: "rentalPayments", rentalId: rental.id }) : undefined} tiles={layout === "tiles"} />;
  }
  return (
    <Section header={rental.vehicle_name ?? "Rental"}>
      <Row label="Recovered" detail={money(Math.round(recovered * 100) / 100) + " of " + money(rental.fixed_cost)} />
      <Row label="Paid so far" detail={money(paid) + " of " + money(rental.fixed_cost)} onClick={onOpen ? () => onOpen({ kind: "rentalPayments", rentalId: rental.id }) : undefined} />
      <Row label="Car per hour" detail={money(rentalRecoveryRate(rental))} />
    </Section>
  );
}

function Collect({ due, onOpen }: { due: ReturnType<typeof unpaidJobs>; onOpen?: (target: Target) => void }) {
  const layout = useLayout();
  if (!due.length) return null;
  const total = due.reduce((sum, entry) => sum + entry.due, 0);
  const rows = due.map(({ job, due: amount }) => (
    <Row key={job.id} label={jobRoute(job)} subtitle={dayLabel(job.business_date)} detail={money(amount)} onClick={onOpen ? () => onOpen({ kind: "job", id: job.id }) : undefined} />
  ));
  if (layout !== "list") return <CollectCard total={total}>{rows}</CollectCard>;
  return (
    <Section header="To collect">
      {rows}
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
          onClick={onOpen ? () => onOpen({ kind: "job", id: job.id }) : undefined} />;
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
          onClick={onOpen ? () => onOpen({ kind: "dayCost", cost: "fuel", date }) : undefined} />
      ) : null}
      {expenses.map(row => {
        const job = ledger.jobs.find(other => other.id === row.job_id);
        return (
          <Row key={row.id} label={CATEGORY[row.category] ?? row.category} subtitle={job ? jobRoute(job) : undefined} detail={money(row.amount)}
            onClick={onOpen ? () => onOpen({ kind: "cost", expense: row }) : undefined} />
        );
      })}
    </Section>
  );
}


/**
 * Paid: payments for the period's jobs, whenever they came in. Cash received: everything that came in during the
 * period, for any job. The two differ when a fare is paid later, as on the old Money screen.
 */
function Money({ ledger, jobs, start, end }: { ledger: Ledger; jobs: Ledger["jobs"]; start: string | null; end: string | null }) {
  const ids = new Set(jobs.map(job => job.id));
  const paid = ledger.payments.filter(row => ids.has(row.job_id)).reduce((total, row) => total + row.amount, 0);
  const cash = ledger.payments.filter(row => !!row.received_on && (!start || row.received_on >= start) && (!end || row.received_on <= end))
    .reduce((total, row) => total + row.amount, 0);
  const layout = useLayout();
  if (!paid && !cash) return null;
  if (layout !== "list") return <MoneyPair paid={paid} cash={cash} />;
  const round = (n: number) => Math.round(n * 100) / 100;
  return (
    <Section>
      <Row label="Paid" detail={money(round(paid))} />
      <Row label="Cash received" detail={money(round(cash))} />
    </Section>
  );
}

/** The period's transactions, and for a day, closing it out against Aximote. */
function More({ ledger, title, start, end, onOpen, closeout = null, date }: {
  ledger: Ledger; title: string; start: string | null; end: string | null; onOpen?: Open; closeout?: "open" | "closed" | "changed" | null; date?: string;
}) {
  if (!onOpen) return null;
  const count = transactions(ledger, start, end).length;
  return (
    <Section>
      <Row label="Transactions" detail={count || undefined} onClick={() => onOpen({ kind: "transactions", title, start, end })} />
      {closeout && date ? (
        <Row label="Close out" detail={closeout === "closed" ? "Closed" : closeout === "changed" ? "Changed" : undefined} onClick={() => onOpen({ kind: "closeout", date })} />
      ) : null}
    </Section>
  );
}
