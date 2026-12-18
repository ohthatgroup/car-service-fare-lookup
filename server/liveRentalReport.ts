import { z } from "zod";
import { Ledger, customerKey, onWorkDays, workDay } from "../src/features/ledger/reportModel";
import { buildReport, customersLedger, customersRange, limitReport, reportTitle, type ReportRange } from "../src/features/today/report";
import { EVERYTHING } from "../src/features/today/reportShows";
import { SharedReport, StoredReport, snapshotOf } from "../src/features/today/sharedReportModel";
import { buildView, ReportView } from "../src/features/today/reportView";

const customerKeys = z.array(z.string()).min(1).max(500);

function savedCustomerScope(
  frozen: { title: string }, range: ReportRange, ledger: Ledger, stored: unknown,
): Set<string> | null | undefined {
  const title = reportTitle(range);
  if (frozen.title === title) return stored == null ? null : undefined;
  const prefix = title + " · ";
  if (!frozen.title.startsWith(prefix)) return undefined;

  // New shares store exactly which customers were selected, separately from the public snapshot.
  if (stored != null) {
    const keys = customerKeys.safeParse(stored);
    return keys.success ? new Set(keys.data.map(customerKey)) : undefined;
  }

  // Old shares only saved a name or a count in the title. Recover an untruncated exact single name;
  // a count or an unnamed selection does not identify a customer safely.
  if (frozen.title.length >= 120) return undefined;
  const name = frozen.title.slice(prefix.length);
  if (!name || /^\d+ customers?$/i.test(name) || name === "No customer") return undefined;
  const key = customerKey(name);
  const matching = ledger.jobs.some(job => job.status === "completed" && customerKey(job.customer) === key &&
    !!range.start && !!range.end && job.business_date >= range.start && job.business_date <= range.end);
  return matching ? new Set([key]) : undefined;
}

/** The RPC result is private. Only a parsed report, not the ledger or its owner, leaves this module. */
export function liveReportFrom(value: unknown, now = new Date()): StoredReport | null {
  if (!value || typeof value !== "object" || !("snapshot" in value)) return null;
  const stored = StoredReport.safeParse(value.snapshot);
  if (!stored.success) return null;
  if (stored.data.v === 2) return liveViewFrom({ ...stored.data, live: false }, value, now);
  const original = SharedReport.safeParse(value.snapshot);
  if (!original.success) return null;
  const frozen = { ...original.data, live: false };
  if (frozen.single || !frozen.start || !frozen.end || !("ledger" in value)) return frozen;
  const parsed = Ledger.safeParse(value.ledger);
  if (!parsed.success) return frozen;
  const ledger = onWorkDays(parsed.data);
  // Only an exact rental period qualifies. The dates of already-sent links never expand.
  const candidates = ledger.rentals.filter(rental => {
    const last = new Date(rental.ends_before + "T12:00:00Z");
    if (!Number.isFinite(last.getTime())) return false;
    last.setUTCDate(last.getUTCDate() - 1);
    return rental.starts_on === frozen.start && last.toISOString().slice(0, 10) === frozen.end;
  });
  const rental = candidates.length === 1 ? candidates[0] : undefined;
  if (!rental) return frozen;
  const range: ReportRange = { kind: "rental", start: frozen.start, end: frozen.end, rental };
  const scope = savedCustomerScope(frozen, range, ledger, "customer_keys" in value ? value.customer_keys : null);
  if (scope === undefined) return frozen;
  const today = workDay(now);
  const full = scope ? buildReport(customersRange(range), customersLedger(ledger, scope), today) : buildReport(range, ledger, today);
  const report = limitReport(full, frozen.shows ?? EVERYTHING);
  const live = SharedReport.safeParse({ ...withSentDetails(snapshotOf(report, now), frozen), title: frozen.title, live: true });
  return live.success ? live.data : frozen;
}

/**
 * What a fresh copy may say beyond its numbers, as the link was sent: a link from before Shows gains no times, notes
 * or payment methods, and the live read leaves notes out, so each ride keeps the note it was sent with.
 */
function withSentDetails(fresh: SharedReport, frozen: SharedReport): SharedReport {
  if (!frozen.shows) {
    const rest: SharedReport = { ...fresh };
    delete rest.shows;
    return { ...rest, rows: fresh.rows.map(row => ({ ...row, start: null, end: null, waiting: null, notes: null, methods: [] })) };
  }
  if (!frozen.shows.notes) return fresh;
  const sent = new Map<string, (string | null)[]>();
  for (const row of frozen.rows) if (row.kind === "ride") sent.set(row.date + "|" + row.ride, [...(sent.get(row.date + "|" + row.ride) ?? []), row.notes ?? null]);
  return { ...fresh, rows: fresh.rows.map(row => (row.kind === "ride" ? { ...row, notes: row.notes ?? sent.get(row.date + "|" + row.ride)?.shift() ?? null } : row)) };
}

/** A picked report's fresh copy for its rental period, with the same picks and customers, and each ride's note as sent. */
function liveViewFrom(frozen: ReportView, value: object, now: Date): ReportView {
  if (!frozen.start || !frozen.end || !("ledger" in value)) return frozen;
  const parsed = Ledger.safeParse(value.ledger);
  if (!parsed.success) return frozen;
  const ledger = onWorkDays(parsed.data);
  const candidates = ledger.rentals.filter(rental => {
    const last = new Date(rental.ends_before + "T12:00:00Z");
    if (!Number.isFinite(last.getTime())) return false;
    last.setUTCDate(last.getUTCDate() - 1);
    return rental.starts_on === frozen.start && last.toISOString().slice(0, 10) === frozen.end;
  });
  const rental = candidates.length === 1 ? candidates[0] : undefined;
  if (!rental) return frozen;
  const range: ReportRange = { kind: "rental", start: frozen.start, end: frozen.end, rental };
  const scope = savedCustomerScope(frozen, range, ledger, "customer_keys" in value ? value.customer_keys : null);
  if (scope === undefined) return frozen;
  const fresh = buildView(range, ledger, workDay(now), frozen.picks, scope, null, now);
  // The live read leaves notes out, so each ride keeps the note it was sent with.
  const sent = new Map<string, (string | null)[]>();
  for (const group of frozen.days) for (const ride of group.rides) sent.set(group.date + "|" + ride.title, [...(sent.get(group.date + "|" + ride.title) ?? []), ride.notes]);
  const days = fresh.days.map(group => ({ ...group, rides: group.rides.map(ride => ({ ...ride, notes: ride.notes ?? sent.get(group.date + "|" + ride.title)?.shift() ?? null })) }));
  const live = ReportView.safeParse({ ...fresh, days, title: frozen.title, live: true });
  return live.success ? live.data : frozen;
}
