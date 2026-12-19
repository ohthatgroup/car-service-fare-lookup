import { useState, type ReactNode } from "react";
import { money } from "../../lib/money";
import { Glass, ChevronLeft, ChevronRight, Plus, PullDown, ReportIcon, Row, Screen, Section } from "../../ui";
import { rentalOn, workDay, useLedger, useOutbox, withPending, type Ledger, type RentalRow } from "../ledger";
import { AddSheet, EntrySheet } from "./AddSheet";
import { closeoutState } from "./closeout";
import { CloseoutSheet } from "./CloseoutSheet";
import { DriveEditSheet } from "./DriveEditSheet";
import { useDriveSyncProblem } from "./DriveSync";
import { DayTimelineSheet, DriveMatchSheet, MatchDrivesRow, type Focus } from "./MatchFlow";
import { FixDaysSheet, FixJobsSheet } from "./FixSheets";
import { flagsFor, matchFix } from "./fixes";
import { RentalSheet } from "../settings/RentalSheet";
import { dayIsOver } from "./match";
import { GasReceiptsSheet, TollsSheet } from "./CostBreakdownSheets";
import { CostEditSheet, DayCostSheet, PaymentEditSheet, PurchaseEditSheet } from "./EditSheets";
import { JobSheet, route as jobRoute } from "./JobSheet";
import { normalize, waitingToSend, type Layer, type Open } from "./layers";
import { ReportSheet } from "./ReportSheet";
import { RentalPaymentsSheet, transactions, TransactionsSheet } from "./TransactionsSheet";
import { rentalDailyRate, rentalRecoveryRate } from "../pricing";
import { dayLabel, hoursLabel, rangeLabel } from "./format";
import { dateOffset, dayTotals, periodLedger, periodTotals, rentalPayments, rentalTotals, unpaidJobs, workWeekDates, type DayTotals } from "./totals";
import { paidTolls } from "./tolls";
import { useWorkWeek } from "./zmanim";
import { CollectCard, MoneyRow, RentalCard, TakeHome } from "./cards";

import type { TodayView } from "./report";
export type { TodayView } from "./report";
export type TodaySearch = { v?: TodayView; d?: string };
/** What a tap on Today opens. */
export type Target = Layer;

type Flow = { focus: Focus; setFocus: (focus: Focus) => void; closeAll: () => void };

/** Take-home for the day, the work week, the rental period or all time, always shown, with what's estimated said plainly. */
export function TodayScreen({ search, onSearch }: { search: TodaySearch; onSearch: (next: TodaySearch) => void }) {
  const ledger = useLedger();
  const outbox = useOutbox();
  // At 1 AM it is still the night before: Today opens on the work day, which starts at 4 AM.
  const today = workDay();
  const [adding, setAdding] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [layers, setLayers] = useState<(Layer & { key: number })[]>([]);
  const [focus, setFocus] = useState<Focus>(null);
  const flow: Flow = { focus, setFocus, closeAll: () => { setFocus(null); setLayers([]); } };
  const data = ledger.data ? withPending(ledger.data, outbox.entries) : null;
  const date = search.d ?? today;
  const userId = ledger.userId;
  const sync = useDriveSyncProblem(userId);
  const open: Open = layer => {
    if (waitingToSend(layer)) return;
    setLayers(current => [...current, { ...normalize(layer), key: Date.now() + Math.random() }]);
  };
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
        onReport={data ? () => setReporting(true) : undefined}
        onOpen={data && userId ? open : undefined}
        waiting={outbox.waiting}
        notices={[
          ...(outbox.failed ? [{ label: (outbox.waiting === 1 ? "1 entry" : outbox.waiting + " entries") + " didn’t send", retry: outbox.retry }] : []),
          ...(sync.problem ? [{ label: "Drives didn’t sync", retry: sync.retry }] : []),
        ]}
      />
      {data && userId ? (
        <>
          {reporting ? (
            <ReportSheet view={search.v ?? data.settings.dashboardPeriod ?? "day"} date={shownDate(search, today)} ledger={data} today={today} onClose={() => setReporting(false)} />
          ) : null}
          <AddSheet open={adding} onClose={() => setAdding(false)} ledger={data} date={date} onPick={entry => open({ kind: "entry", entry, date })}
            onDrives={() => open({ kind: "drives", date })} onOtherCosts={() => open({ kind: "dayCost", cost: "other", date })} />
          {layers.map(layer => (
            <LayerSheet key={layer.key} layer={layer} ledger={data} userId={userId} today={today} pendingIds={outbox.entries.map(entry => entry.id)}
              onClose={() => close(layer.key)} onOpen={open} flow={flow} />
          ))}
        </>
      ) : null}
    </>
  );
}

function LayerSheet({ layer, ledger, userId, today, pendingIds, onClose, onOpen, flow }: {
  layer: Layer; ledger: Ledger; userId: string; today: string; pendingIds: string[]; onClose: () => void; onOpen: Open; flow: Flow;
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
      return (
        <DayTimelineSheet date={layer.date} ledger={ledger} userId={userId} focus={flow.focus} onOpen={onOpen}
          onClose={() => { flow.setFocus(null); onClose(); }}
          onMatch={driveId => onOpen({ kind: "match", date: layer.date, driveId, all: false })}
          onMatchAll={() => onOpen({ kind: "match", date: layer.date, driveId: null, all: true })} />
      );
    case "match":
      return (
        <DriveMatchSheet date={layer.date} driveId={layer.driveId} ledger={ledger} userId={userId} advance={layer.all} onClose={onClose}
          onDone={(left, jobId, driveId) => {
            // Where matching ends depends on where it stands: the day's last drive after its work is done leads on to
            // closing the day; a run through them all goes back to Today; one drive goes back to the day, into its job.
            if (!left && dayIsOver(layer.date, ledger)) {
              flow.closeAll();
              onOpen({ kind: "closeout", date: layer.date });
            } else if (layer.all) {
              flow.closeAll();
            } else {
              flow.setFocus({ jobId, driveId });
              onClose();
            }
          }} />
      );
    case "closeout":
      return <CloseoutSheet date={layer.date} ledger={ledger} userId={userId} onClose={onClose} onOpen={onOpen} />;
    case "transactions":
      return <TransactionsSheet title={layer.title} start={layer.start} end={layer.end} ledger={ledger} onClose={onClose} onOpen={onOpen} />;
    case "rentalPayments": {
      const rental = ledger.rentals.find(row => row.id === layer.rentalId);
      return rental ? <RentalPaymentsSheet rental={rental} ledger={ledger} today={today} onClose={onClose} onOpen={onOpen} /> : null;
    }
    case "gasReceipts":
      return <GasReceiptsSheet start={layer.start} end={layer.end} ledger={ledger} onClose={onClose} onOpen={onOpen} />;
    case "tolls":
      return <TollsSheet start={layer.start} end={layer.end} ledger={ledger} onClose={onClose} onOpen={onOpen} />;
    case "jobs":
      return <FixJobsSheet title={layer.title} ids={layer.ids} ledger={ledger} onClose={onClose} onOpen={onOpen} />;
    case "days":
      return <FixDaysSheet title={layer.title} open={layer.open} days={layer.days} onClose={onClose} onOpen={onOpen} />;
    case "rental":
      return <RentalSheet open onClose={onClose} rental={null} ledger={ledger} userId={userId} today={today} />;
  }
}

/** The day Today shows: the one in the address, or today. */
const shownDate = (search: TodaySearch, today: string) => (search.d && /^\d{4}-\d{2}-\d{2}$/.test(search.d) ? search.d : today);

/** Something that didn't go through, said in a few words, with Try again. */
export type Notice = { label: string; retry: () => void };

export function TodayContent({ search, onSearch, today, ledger, status, onAdd, onReport, onOpen, waiting = 0, notices = [] }: {
  search: TodaySearch; onSearch: (next: TodaySearch) => void; today: string; ledger: Ledger | null; status?: string;
  onAdd?: () => void; onReport?: () => void; onOpen?: (target: Target) => void; waiting?: number; notices?: readonly Notice[];
}) {
  const opensOn = ledger?.settings.dashboardPeriod ?? "day";
  const view = search.v ?? opensOn;
  const date = shownDate(search, today);
  const onDate = (d: string) => onSearch({ ...search, d: d === today ? undefined : d });
  // The period is chosen from the title of the period shown, so the four choices stay out of sight until wanted.
  const period = (title: string) => (
    <PullDown label="Period" title={title} value={view} options={PERIODS} onChange={value => onSearch({ v: value === opensOn ? undefined : value, d: search.d })} />
  );
  const props = ledger ? { ledger, date, today, onDate, onOpen, period } : null;
  return (
    <Screen
      title="Dashboard"
      trailing={onAdd ? (
        <span className="flex items-center gap-2">
          {onReport ? (
            <button type="button" onClick={onReport} aria-label="Report" data-glass-host="" className="glass grid size-tap place-items-center rounded-full text-tint"><Glass />
              <ReportIcon className="size-[1.375rem]" />
            </button>
          ) : null}
          <button type="button" onClick={onAdd} aria-label="Add" data-glass-host="" className="glass grid size-tap place-items-center rounded-full text-tint"><Glass />
            <Plus className="size-6" />
          </button>
        </span>
      ) : undefined}
    >
      {notices.map(notice => (
        <p key={notice.label} role="alert" className="mb-3 flex items-center gap-3 rounded-2xl bg-surface pl-4 text-footnote">
          <span className="flex-1 text-red">{notice.label}</span>
          <button type="button" onClick={notice.retry} className="min-h-tap px-4 font-semibold text-tint active:opacity-70">Try again</button>
        </p>
      ))}
      {waiting && !notices.some(notice => notice.label.endsWith("didn’t send")) ? (
        <p role="status" className="mb-3 rounded-2xl bg-surface px-4 py-2.5 text-footnote text-label-2">
          {(waiting === 1 ? "1 entry" : waiting + " entries") + " waiting to send"}
        </p>
      ) : null}
      {props ? (
        view === "day" ? <DayView {...props} />
          : view === "week" ? <WeekView {...props} />
            : view === "rental" ? <RentalView {...props} />
              : <AllView {...props} />
      ) : (
        <p className="px-4 py-8 text-center text-label-2">{status}</p>
      )}
    </Screen>
  );
}

/** In a week, a rental period or all time, drives still to match keep their own row, as on a day. */
function PeriodMatchRow({ days, onOpen }: { days: readonly DayTotals[]; onOpen?: (target: Target) => void }) {
  const { count, fix } = matchFix(days);
  if (!count || !fix || !onOpen) return null;
  return <MatchDrivesRow count={count} onOpen={() => onOpen(fix)} />;
}

type ViewProps = { ledger: Ledger; date: string; today: string; onDate: (date: string) => void; onOpen?: (target: Target) => void; period: (title: string) => ReactNode };

const PERIODS = [
  { value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "rental", label: "Rental period" }, { value: "all", label: "All time" },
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
        // Drives to match have their own row under the result, so the flags leave them out.
        flags={flagsFor({ missing: day.missing, days: [day], jobs: day.jobs })}
        onFix={onOpen}
        estimated={day.missing.length > 0}
        gross={day.gross}
        costs={day.operatingCost}
        car={day.carCost}
        hours={day.hours}
        planned={ledger.settings.dailyHours ?? null}
        row={onOpen && (day.unmatched.length || day.drives.length)
          ? <MatchDrivesRow count={day.unmatched.length} closed={closeoutState(date, ledger).state === "closed"} onOpen={() => onOpen({ kind: "drives", date })} />
          : undefined}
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
        flags={flagsFor({ missing: totals.missing, days: totals.days, jobs: totals.jobs, uncertainIds: selected.uncertainIds })}
        onFix={onOpen}
        estimated={totals.missing.length > 0}
        gross={totals.gross}
        costs={totals.operating}
        car={totals.carCost}
        hours={totals.hours}
        planned={ledger.settings.weeklyHours ?? null}
        row={<PeriodMatchRow days={totals.days} onOpen={onOpen} />}
      />
      <Money ledger={ledger} jobs={totals.jobs} gross={totals.gross} due={due} start={start} end={end} />
      <Collect due={due} onOpen={onOpen} withTotal={false} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
      <More ledger={ledger} title={rangeLabel(start, end)} start={start} end={end} onOpen={onOpen} />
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
        flags={flagsFor({ missing: totals.missing, days: totals.days, jobs: totals.jobs })}
        onFix={onOpen}
        estimated={totals.missing.length > 0}
        gross={totals.gross}
        costs={totals.operating}
        car={totals.carCost}
        hours={totals.hours}
        planned={planned || null}
        row={<PeriodMatchRow days={totals.days} onOpen={onOpen} />}
      />
      <Money ledger={ledger} jobs={totals.jobs} gross={totals.gross} due={due} start={null} end={null} />
      <Collect due={due} onOpen={onOpen} withTotal={false} />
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
        <Stepper period={period} title="Rental period" />
        <p className="px-4 py-8 text-center text-label-2">No rental periods</p>
      </>
    );
  }
  const index = rentals.indexOf(rental);
  // Gas receipts true up the Aximote estimate once the rental period is over.
  const totals = rentalTotals(rental, ledger, today);
  const { last, costs, takeHome, missing } = totals;
  const due = unpaidJobs(totals.jobs, ledger);
  const tolls = paidTolls(periodLedger({ start: rental.starts_on, end: last }, ledger).ledger.expenses);
  return (
    <>
      <Stepper period={period} title={rangeLabel(rental.starts_on, last)}
        onPrev={index > 0 ? () => onDate(rentals[index - 1]?.starts_on ?? date) : undefined}
        onNext={index < rentals.length - 1 ? () => onDate(rentals[index + 1]?.starts_on ?? date) : undefined} />
      <TakeHome
        takeHome={takeHome}
        flags={flagsFor({ missing, days: totals.days, jobs: totals.jobs })}
        onFix={onOpen}
        estimated={missing.length > 0}
        gross={totals.gross}
        costs={costs}
        car={totals.carCost}
        hours={totals.hours}
        planned={rental.planned_hours}
        row={<PeriodMatchRow days={totals.days} onOpen={onOpen} />}
        extra={
          <>
            <Row label="Gas receipts" detail={money(totals.receipts)}
              subtitle={"Aximote " + money(Math.round(totals.aximoteFuel * 100) / 100)}
              onClick={onOpen ? () => onOpen({ kind: "gasReceipts", start: rental.starts_on, end: last }) : undefined} />
            <Row label="Tolls" detail={money(Math.round(tolls.reduce((sum, row) => sum + row.amount, 0) * 100) / 100)}
              subtitle={tolls.length === 1 ? "1 crossing" : tolls.length + " crossings"}
              onClick={onOpen ? () => onOpen({ kind: "tolls", start: rental.starts_on, end: last }) : undefined} />
          </>
        }
      />
      <RentalMoney rental={rental} ledger={ledger} recovered={totals.carCost} onOpen={onOpen} />
      <Money ledger={ledger} jobs={totals.jobs} gross={totals.gross} due={due} start={rental.starts_on} end={last} />
      <Collect due={due} onOpen={onOpen} withTotal={false} />
      <Jobs ledger={ledger} jobs={totals.jobs} showDates onOpen={onOpen} />
      <More ledger={ledger} title={rangeLabel(rental.starts_on, last)} start={rental.starts_on} end={last} onOpen={onOpen} />
    </>
  );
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

/** The rental: what the car has recovered at its hourly cost (or cost so far, by the day), what's been paid, and the rate itself. */
function RentalMoney({ rental, ledger, recovered, onOpen }: { rental: RentalRow; ledger: Ledger; recovered: number; onOpen?: Open }) {
  if (!rental.repayment_required) return null;
  const paid = rentalPayments(rental, ledger.expenses).reduce((total, row) => total + row.amount, 0);
  const byDay = ledger.settings.carRecovery === "day";
  return (
    <RentalCard name={rental.vehicle_name ?? "Rental"} recovered={recovered} paid={paid} total={rental.fixed_cost} byDay={byDay}
      perHour={byDay ? rentalDailyRate(rental) : rentalRecoveryRate(rental)}
      onOpen={onOpen ? () => onOpen({ kind: "rentalPayments", rentalId: rental.id }) : undefined} />
  );
}

/** The unpaid jobs. `withTotal` false where the Money card's Owed already shows the total. */
function Collect({ due, onOpen, withTotal = true }: { due: ReturnType<typeof unpaidJobs>; onOpen?: (target: Target) => void; withTotal?: boolean }) {
  if (!due.length) return null;
  const total = due.reduce((sum, entry) => sum + entry.due, 0);
  return (
    <CollectCard total={withTotal ? total : undefined}>
      {due.map(({ job, due: amount }) => (
        <Row key={job.id} label={jobRoute(job)} subtitle={dayLabel(job.business_date)} detail={money(amount)} onClick={onOpen ? () => onOpen({ kind: "job", id: job.id }) : undefined} />
      ))}
    </CollectCard>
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
 * Earned: the period's fares. Paid: payments for those jobs, whenever they came in. Owed: what's left on them.
 * Cash received (money that came in during the period, for any job) shows only when it differs from Paid.
 */
function Money({ ledger, jobs, gross, due, start, end }: {
  ledger: Ledger; jobs: Ledger["jobs"]; gross: number; due: ReturnType<typeof unpaidJobs>; start: string | null; end: string | null;
}) {
  const ids = new Set(jobs.map(job => job.id));
  const paid = ledger.payments.filter(row => ids.has(row.job_id)).reduce((total, row) => total + row.amount, 0);
  const cash = ledger.payments.filter(row => !!row.received_on && (!start || row.received_on >= start) && (!end || row.received_on <= end))
    .reduce((total, row) => total + row.amount, 0);
  const owed = due.reduce((total, entry) => total + entry.due, 0);
  if (!gross && !paid && !cash) return null;
  return <MoneyRow earned={gross} paid={paid} owed={owed} cash={cash} above={due.length > 0} />;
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
