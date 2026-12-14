import { useState } from "react";
import { money } from "../../lib/money";
import { Row, Screen, Section, Sheet, Wordmark } from "../../ui";
import { CollectCard, MoneyPair, RentalCard, TakeHome } from "./cards";
import type { Flag } from "./fixes";
import { dayLabel, hoursLabel } from "./format";
import { useSharedReport, type SharedReport, type SharedRow } from "./reportShare";

const round = (n: number) => Math.round(n * 100) / 100;
/** "-$12.50" as Today writes a cost: with a true minus. */
const signed = (n: number) => (n < 0 ? "−" : "") + money(Math.abs(round(n)));
const made = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** A read-only report laid out like Today. Rental links can show a fresh version on the same URL. */
export function SharedReportScreen({ code }: { code: string }) {
  const lookup = useSharedReport(code);
  return (
    <Screen title={<Wordmark />}>
      {lookup.data ? <Body report={lookup.data} /> : (
        <p className="px-4 py-8 text-center text-label-2">
          {lookup.data === null ? "This report link was turned off." : lookup.isError ? lookup.error.message : "Loading…"}
        </p>
      )}
    </Screen>
  );
}

function Body({ report }: { report: SharedReport }) {
  const [open, setOpen] = useState<SharedRow | null>(null);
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
      <TakeHome takeHome={report.takeHome} flags={flags} estimated={report.estimated} gross={report.gross} costs={report.costs} car={report.car}
        hours={report.hours} planned={report.planned}
        extra={report.receipts ? <Row label="Gas receipts" detail={money(report.receipts.amount)} subtitle={"Aximote " + money(round(report.receipts.aximote))} /> : undefined} />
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
          {rows.map((row, index) => <RideRow key={index} row={row} onOpen={() => setOpen(row)} />)}
        </Section>
      )) : <Section header="Rides"><Row label="No rides" /></Section>}
      {report.costLines.length ? (
        <Section header="Costs">
          {report.costLines.map((line, index) => <Row key={index} label={line.label} subtitle={line.detail ?? undefined} detail={money(line.amount)} />)}
        </Section>
      ) : null}
      {open ? <RideSheet row={open} onClose={() => setOpen(null)} /> : null}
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
function RideRow({ row, onOpen }: { row: SharedRow; onOpen: () => void }) {
  if (row.kind === "day") return <Row label={row.ride} detail={signed(-row.expenses)} onClick={onOpen} />;
  const parts = [row.minutes != null ? hoursLabel(row.minutes / 60) : "No working time", row.due ? "Due " + money(row.due) : null].filter(Boolean);
  return <Row label={row.ride} subtitle={parts.join(" · ")} detail={row.income != null ? money(row.income) : "No fare"} onClick={onOpen} />;
}

const COSTS = [
  { key: "gas", label: "Gas" },
  { key: "tolls", label: "Tolls" },
  { key: "parking", label: "Parking" },
  { key: "other", label: "Other" },
  { key: "car", label: "Car" },
] as const;

/** One ride, or one day's own costs: what came in, what it cost, and where the balance stood after it. */
function RideSheet({ row, onClose }: { row: SharedRow; onClose: () => void }) {
  const costs = COSTS.filter(cost => row[cost.key]);
  const ride = row.kind === "ride";
  return (
    <Sheet open onClose={onClose} title={row.ride} closeLabel="Done">
      <Section>
        <Row label="Date" detail={dayLabel(row.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} />
        {ride ? <Row label="Working time" detail={row.minutes != null ? hoursLabel(row.minutes / 60) : "None"} /> : null}
      </Section>
      {ride ? (
        <Section>
          <Row label="Fare" detail={row.income != null ? money(row.income) : "No fare"} />
          {row.income != null ? <Row label="Paid" detail={money(row.paid ?? 0)} /> : null}
          {row.due ? <Row label="Due" detail={<span className="text-orange">{money(row.due)}</span>} /> : null}
        </Section>
      ) : null}
      <Section header="Costs">
        {costs.length ? costs.map(cost => <Row key={cost.key} label={cost.label} detail={money(row[cost.key])} />) : <Row label="No costs" />}
      </Section>
      <Section>
        <Row label="Net" detail={<span className="font-semibold">{signed(row.net)}</span>} />
        <Row label="Balance" detail={signed(row.balance)} />
      </Section>
    </Sheet>
  );
}
