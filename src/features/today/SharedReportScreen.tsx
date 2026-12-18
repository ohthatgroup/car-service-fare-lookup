import { useState } from "react";
import { money } from "../../lib/money";
import { Row, Screen, Section, Sheet, Wordmark } from "../../ui";
import { CollectCard, FaresCard, MoneyPair, RentalCard, TakeHome } from "./cards";
import type { Flag } from "./fixes";
import { dayLabel, hoursLabel } from "./format";
import { useSharedReport, type SharedReport, type SharedRow } from "./reportShare";
import { rideFacts, rideTimes } from "./reportRide";
import { EVERYTHING, type Shows } from "./reportShows";
import type { ReportView } from "./reportView";
import { ReportViewBody } from "./ReportViewBody";

const round = (n: number) => Math.round(n * 100) / 100;
/** "-$12.50" as Today writes a cost: with a true minus. */
const signed = (n: number) => (n < 0 ? "−" : "") + money(Math.abs(round(n)));
const made = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** A read-only report laid out like Today. Rental links can show a fresh version on the same URL. */
export function SharedReportScreen({ code }: { code: string }) {
  const lookup = useSharedReport(code);
  return (
    <Screen title={<Wordmark />}>
      {lookup.data ? (lookup.data.v === 2 ? <ViewBody view={lookup.data} /> : <Body report={lookup.data} />) : (
        <p className="px-4 py-8 text-center text-label-2">
          {lookup.data === null ? "This report link was turned off." : lookup.isError ? lookup.error.message : "Loading…"}
        </p>
      )}
    </Screen>
  );
}

/** A report as picked under Shows: only what was picked. */
function ViewBody({ view }: { view: ReportView }) {
  return (
    <>
      <header className="mb-3 flex min-h-tap flex-col items-center justify-center text-center">
        <h2 className="text-headline font-semibold">{view.title}</h2>
        <p className="text-footnote text-label-2">{view.live ? "Updated " : "Made "}{made.format(new Date(view.made))}</p>
      </header>
      <ReportViewBody view={view} />
    </>
  );
}

function Body({ report }: { report: SharedReport }) {
  const [open, setOpen] = useState<SharedRow | null>(null);
  // A link from before Shows shows what it always did.
  const shows = report.shows ?? EVERYTHING;
  const flags: Flag[] = report.flags.map(label => ({ key: label as Flag["key"], label, fix: null }));
  // Newest day first, as Today lists jobs, each day's rides newest first and its own costs last. The running balance stays the report's own, oldest first.
  const days = groupByDay(report.rows).reverse().map(([date, rows]) =>
    [date, [...rows.filter(row => row.kind === "ride").reverse(), ...rows.filter(row => row.kind === "day")]] as [string, SharedRow[]]);
  return (
    <>
      <header className="mb-3 flex min-h-tap flex-col items-center justify-center text-center">
        <h2 className="text-headline font-semibold">{report.title}</h2>
        <p className="text-footnote text-label-2">{report.live ? "Updated " : "Made "}{made.format(new Date(report.made))}</p>
      </header>
      {shows.costs ? (
        <TakeHome takeHome={report.takeHome} flags={flags} estimated={report.estimated} gross={shows.fares ? report.gross : null} costs={report.costs} car={report.car}
          hours={report.hours} planned={report.planned} time={shows.times}
          extra={report.receipts ? <Row label="Gas receipts" detail={money(report.receipts.amount)} subtitle={"Aximote " + money(round(report.receipts.aximote))} /> : undefined} />
      ) : <FaresCard gross={shows.fares ? report.gross : null} hours={shows.times ? report.hours : null} planned={report.planned} />}
      {report.rental ? (
        <RentalCard name={report.rental.name} recovered={report.rental.recovered} paid={report.rental.paid} total={report.rental.total}
          perHour={report.rental.rate} byDay={report.rental.byDay} />
      ) : null}
      {report.collect.length ? (
        <CollectCard total={report.collect.reduce((sum, entry) => sum + entry.due, 0)}>
          {report.collect.map((entry, index) => <Row key={index} label={entry.route} subtitle={dayLabel(entry.date)} detail={money(entry.due)} />)}
        </CollectCard>
      ) : null}
      {report.money ? <MoneyPair paid={report.money.paid} cash={report.money.cash} /> : null}
      {days.length ? days.map(([date, rows]) => (
        <Section key={date} header={report.single ? rideCount(rows) : dayLabel(date)}>
          {rows.map((row, index) => <RideRow key={index} row={row} shows={shows} onOpen={() => setOpen(row)} />)}
        </Section>
      )) : <Section header="Rides"><Row label="No rides" /></Section>}
      {report.costLines.length ? (
        <Section header="Costs">
          {report.costLines.map((line, index) => <Row key={index} label={line.label} subtitle={line.detail ?? undefined} detail={money(line.amount)} />)}
        </Section>
      ) : null}
      {open ? <RideSheet row={open} shows={shows} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function groupByDay(rows: readonly SharedRow[]): [string, SharedRow[]][] {
  const days = new Map<string, SharedRow[]>();
  for (const row of rows) days.set(row.date, [...(days.get(row.date) ?? []), row]);
  return [...days];
}

function rideCount(rows: readonly SharedRow[]): string {
  const count = rows.filter(row => row.kind === "ride").length;
  return count === 1 ? "1 ride" : count + " rides";
}

/** A ride with its fare, as Today lists a job; a day's own costs with what they took. */
function RideRow({ row, shows, onOpen }: { row: SharedRow; shows: Shows; onOpen: () => void }) {
  if (row.kind === "day") return <Row label={row.ride} detail={signed(-row.expenses)} onClick={onOpen} />;
  const parts = [...rideFacts(ride(row), shows), shows.paid && row.due ? "Due " + money(row.due) : null].filter(Boolean);
  return <Row label={row.ride} subtitle={parts.join(" · ") || undefined} detail={shows.fares ? (row.income != null ? money(row.income) : "No fare") : undefined} onClick={onOpen} />;
}

const ride = (row: SharedRow) => ({ minutes: row.minutes, start: row.start ?? null, end: row.end ?? null, waiting: row.waiting ?? null, methods: row.methods ?? [] });

const COSTS = [
  { key: "gas", label: "Gas" },
  { key: "tolls", label: "Tolls" },
  { key: "parking", label: "Parking" },
  { key: "other", label: "Other" },
  { key: "car", label: "Car" },
] as const;

/** One ride, or one day's own costs: what came in, what it cost, and where the balance stood after it. */
function RideSheet({ row, shows, onClose }: { row: SharedRow; shows: Shows; onClose: () => void }) {
  const costs = COSTS.filter(cost => row[cost.key]);
  const isRide = row.kind === "ride";
  const times = rideTimes(ride(row));
  const hasMoney = isRide && (shows.fares || shows.paid || (shows.method && !!row.methods?.length));
  return (
    <Sheet open onClose={onClose} title={row.ride} closeLabel="Done">
      <Section>
        <Row label="Date" detail={dayLabel(row.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} />
        {isRide && shows.times && times ? <Row label="Time" detail={times} /> : null}
        {isRide && shows.times ? <Row label="Working time" detail={row.minutes != null ? hoursLabel(row.minutes / 60) : "None"} /> : null}
        {isRide && shows.times && row.waiting ? <Row label="Waiting" detail={hoursLabel(row.waiting / 60)} /> : null}
      </Section>
      {hasMoney ? (
        <Section>
          {shows.fares ? <Row label="Fare" detail={row.income != null ? money(row.income) : "No fare"} /> : null}
          {shows.paid && row.paid != null ? <Row label="Paid" detail={money(row.paid)} /> : null}
          {shows.paid && row.due ? <Row label="Due" detail={<span className="text-orange">{money(row.due)}</span>} /> : null}
          {shows.method && row.methods?.length ? <Row label="Paid by" detail={row.methods.join(", ")} /> : null}
        </Section>
      ) : null}
      {isRide && shows.notes && row.notes ? (
        <Section header="Notes">
          <p className="px-4 py-3 whitespace-pre-wrap wrap-anywhere">{row.notes}</p>
        </Section>
      ) : null}
      {shows.costs ? (
        <>
          <Section header="Costs">
            {costs.length ? costs.map(cost => <Row key={cost.key} label={cost.label} detail={money(row[cost.key])} />) : <Row label="No costs" />}
          </Section>
          <Section>
            <Row label="Net" detail={<span className="font-semibold">{signed(row.net)}</span>} />
            <Row label="Balance" detail={signed(row.balance)} />
          </Section>
        </>
      ) : null}
    </Sheet>
  );
}
