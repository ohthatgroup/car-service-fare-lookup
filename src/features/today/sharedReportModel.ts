import { z } from "zod";
import type { Report } from "./report";
import { ShowsSchema } from "./reportShows";
import { ReportView } from "./reportView";

const amount = z.number().finite();
const text = (max: number) => z.string().max(max);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * A report as its link shows it: a frozen copy of the whole report, made on the phone when it was shared, with each
 * ride's fare, time, payment and costs so the reader can open any ride. Stored in fl2_report_shares.snapshot and
 * read back by anyone with the code through fl_get_report_share.
 */
export const SharedReport = z.object({
  v: z.literal(1),
  /** When the copy was made. */
  made: z.string().datetime(),
  live: z.boolean().optional(),
  title: text(120),
  start: date.nullable(),
  end: date.nullable(),
  single: z.boolean(),
  takeHome: amount,
  gross: amount,
  costs: amount,
  car: amount,
  hours: amount,
  planned: amount.nullable(),
  estimated: z.boolean(),
  flags: z.array(text(80)).max(20),
  collect: z.array(z.object({ route: text(600), date, due: amount })).max(2000),
  money: z.object({ paid: amount, cash: amount }).nullable(),
  costLines: z.array(z.object({ label: text(40), detail: text(600).nullable(), amount })).max(500),
  rental: z.object({ name: text(80), recovered: amount, paid: amount, total: amount, rate: amount, byDay: z.boolean() }).nullable(),
  receipts: z.object({ amount, aximote: amount }).nullable(),
  /** What the report shows; a link made before Shows shows what it always did. */
  shows: ShowsSchema.optional(),
  rows: z.array(z.object({
    date, ride: text(600), kind: z.enum(["ride", "day"]),
    income: amount.nullable(), minutes: amount.nullable(), paid: amount.nullable(), due: amount.nullable(),
    gas: amount, tolls: amount, parking: amount, other: amount, car: amount, expenses: amount, net: amount, balance: amount,
    start: text(40).nullable().optional(), end: text(40).nullable().optional(),
    waiting: amount.nullable().optional(), notes: text(8000).nullable().optional(), methods: z.array(text(40)).max(10).optional(),
  })).max(5000),
});
export type SharedReport = z.infer<typeof SharedReport>;
export type SharedRow = SharedReport["rows"][number];

/** The copy a link keeps: everything the report shows, with each ride's own details beside its row. */
export function snapshotOf(report: Report, made: Date = new Date()): SharedReport {
  const jobs = new Map(report.jobs.map(job => [job.id, job]));
  return {
    v: 1, made: made.toISOString(), title: report.title, start: report.start, end: report.end, single: report.single,
    takeHome: report.takeHome, gross: report.gross, costs: report.costs, car: report.car, hours: report.hours, planned: report.planned,
    estimated: report.estimated, flags: report.flags, collect: report.collect, money: report.money, costLines: report.costLines,
    rental: report.rental, receipts: report.receipts, shows: report.shows,
    // Each ride's customer stays in the app; a report of some customers names them in its title.
    rows: report.rows.map(({ jobId, date, ride, income, gas, tolls, parking, other, car, expenses, net, balance }) => {
      const job = jobId ? jobs.get(jobId) : undefined;
      return {
        date, ride, kind: jobId ? "ride" as const : "day" as const, income, minutes: job?.minutes ?? null, paid: job ? job.paid : null, due: job ? job.due : null,
        gas, tolls, parking, other, car, expenses, net, balance,
        start: job?.start ?? null, end: job?.end ?? null, waiting: job?.waiting ?? null, notes: job?.notes ?? null, methods: job?.methods ?? [],
      };
    }),
  };
}

/** A report link code: 32 lower-case hex characters, from a UUID without its dashes. */
export const REPORT_CODE = /^[a-f0-9]{32}$/;

export function reportLinkFor(origin: string, code: string): string {
  return origin + "/r/" + code;
}

/** What a link can hold: a whole report (version 1), or a report as picked under Shows (version 2). */
export const StoredReport = z.union([SharedReport, ReportView]);
export type StoredReport = z.infer<typeof StoredReport>;
