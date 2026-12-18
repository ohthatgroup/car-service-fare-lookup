import { useState } from "react";
import { money } from "../../lib/money";
import { Row, Section, Segmented, Sheet } from "../../ui";
import type { Ledger } from "../ledger";
import { dayLabel } from "./format";
import { expenseJobIds, route } from "./JobSheet";
import type { Open } from "./layers";
import { periodLedger, periodTotals } from "./totals";
import { groupTolls, paidTolls, tollName } from "./tolls";

const round2 = (n: number) => Math.round(n * 100) / 100;
const perGallon = (amount: number, gallons: number) => "$" + (amount / gallons).toFixed(3);

/** A period's gas receipts: what they come to against Aximote, then each receipt, newest first. */
export function GasReceiptsSheet({ start, end, ledger, onClose, onOpen }: {
  start: string | null; end: string | null; ledger: Ledger; onClose: () => void; onOpen: Open;
}) {
  const period = periodLedger({ start, end }, ledger);
  const totals = periodTotals(period);
  const receipts = [...period.ledger.purchases].sort((a, b) => b.business_date.localeCompare(a.business_date) || (b.purchased_at ?? "").localeCompare(a.purchased_at ?? ""));
  const measured = receipts.filter(row => row.gallons != null && row.gallons > 0);
  const gallons = measured.reduce((sum, row) => sum + (row.gallons ?? 0), 0);
  const paidForMeasured = measured.reduce((sum, row) => sum + row.amount, 0);
  return (
    <Sheet open onClose={onClose} closeLabel="Close" title="Gas receipts">
      {!receipts.length ? <p className="px-4 py-8 text-center text-label-2">No gas receipts</p> : (
        <>
          <Section>
            <Row label="Total" detail={money(totals.receipts)} />
            {totals.aximoteFuel > 0 ? <Row label="Aximote" detail={money(round2(totals.aximoteFuel))} /> : null}
            {gallons > 0 ? <Row label="Gallons" detail={round2(gallons).toLocaleString("en-US")} /> : null}
            {gallons > 0 ? <Row label="Per gallon" detail={perGallon(paidForMeasured, gallons)} /> : null}
          </Section>
          <Section header={receipts.length === 1 ? "1 receipt" : receipts.length + " receipts"}>
            {receipts.map(row => (
              <Row key={row.id} label={dayLabel(row.business_date)}
                subtitle={row.gallons ? row.gallons + " gal · " + perGallon(row.amount, row.gallons) + "/gal" : undefined}
                detail={money(row.amount)} onClick={() => onOpen({ kind: "purchase", purchase: row })} />
            ))}
          </Section>
        </>
      )}
    </Sheet>
  );
}

type By = "day" | "toll";
const BY: { value: By; label: string }[] = [{ value: "day", label: "Day" }, { value: "toll", label: "Toll" }];

/** A period's tolls, grouped by day or by toll. Each crossing opens to change it. */
export function TollsSheet({ start, end, ledger, onClose, onOpen }: {
  start: string | null; end: string | null; ledger: Ledger; onClose: () => void; onOpen: Open;
}) {
  const [by, setBy] = useState<By>("day");
  const rows = paidTolls(periodLedger({ start, end }, ledger).ledger.expenses);
  const groups = groupTolls(rows, by, date => dayLabel(date));
  const total = round2(rows.reduce((sum, row) => sum + row.amount, 0));
  const job = (row: (typeof rows)[number]) => {
    const ids = expenseJobIds(row);
    const first = ledger.jobs.find(other => other.id === ids[0]);
    return ids.length > 1 ? ids.length + " jobs" : first ? route(first) : undefined;
  };
  return (
    <Sheet open onClose={onClose} closeLabel="Close" title="Tolls">
      {!rows.length ? <p className="px-4 py-8 text-center text-label-2">No tolls</p> : (
        <>
          <Section>
            <Row label="Total" subtitle={rows.length === 1 ? "1 crossing" : rows.length + " crossings"} detail={money(total)} />
            <Segmented label="Group by" value={by} options={BY} onChange={setBy} />
          </Section>
          {groups.map(group => (
            <Section key={group.key} header={group.title + " · " + money(group.total)}>
              {group.rows.map(row => (
                <Row key={row.id} label={by === "day" ? tollName(row.notes) : dayLabel(row.business_date)} subtitle={job(row)}
                  detail={money(row.amount)} onClick={() => onOpen({ kind: "cost", expense: row })} />
              ))}
            </Section>
          ))}
        </>
      )}
    </Sheet>
  );
}
