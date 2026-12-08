import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "../../lib/supabase";
import { useAccount } from "../account";
import type { Report } from "./report";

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
  rows: z.array(z.object({
    date, ride: text(600), kind: z.enum(["ride", "day"]),
    income: amount.nullable(), minutes: amount.nullable(), paid: amount.nullable(), due: amount.nullable(),
    gas: amount, tolls: amount, parking: amount, other: amount, car: amount, expenses: amount, net: amount, balance: amount,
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
    rental: report.rental, receipts: report.receipts,
    // Each ride's customer stays in the app; a report of some customers names them in its title.
    rows: report.rows.map(({ jobId, date, ride, income, gas, tolls, parking, other, car, expenses, net, balance }) => {
      const job = jobId ? jobs.get(jobId) : undefined;
      return {
        date, ride, kind: jobId ? "ride" as const : "day" as const, income, minutes: job?.minutes ?? null, paid: job ? job.paid : null, due: job ? job.due : null,
        gas, tolls, parking, other, car, expenses, net, balance,
      };
    }),
  };
}

/** A report link code: 32 lower-case hex characters, from a UUID without its dashes. */
export const REPORT_CODE = /^[a-f0-9]{32}$/;

export function reportLinkFor(origin: string, code: string): string {
  return origin + "/r/" + code;
}

export type ReportShareResult = "shared" | "copied" | "cancelled";

/**
 * One tap: the link is made on the phone, the share sheet opens at once, and the copy is saved alongside. Safari only
 * opens the share sheet straight from a tap, so nothing is awaited before navigator.share. Throws when the copy
 * can't be saved, since the link would lead nowhere.
 */
export async function shareReport(report: Report, origin = window.location.origin): Promise<ReportShareResult> {
  if (!navigator.onLine) throw new Error("No signal. Try again.");
  // Checked as the link's page will read it, so a link never goes out to a page that can't show it.
  const snapshot = SharedReport.safeParse(snapshotOf(report));
  if (!snapshot.success) throw new Error("This report is too long for a link. Pick fewer days.");
  const code = crypto.randomUUID().replaceAll("-", "");
  const url = reportLinkFor(origin, code);
  const saved = saveReport(code, snapshot.data);
  if (navigator.share) {
    const opened = navigator.share({ title: report.title, url }).then(
      () => "shared" as const,
      (error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelled" as const;
        throw error;
      },
    );
    const [result] = await Promise.all([opened, saved]);
    // A link that was never sent isn't kept.
    if (result === "cancelled") await turnOffReportLink(code).catch(() => undefined);
    return result;
  }
  await saved;
  await navigator.clipboard.writeText(url);
  return "copied";
}

async function saveReport(code: string, snapshot: SharedReport): Promise<void> {
  const { error } = await supabase.from("fl2_report_shares").insert({ code, title: snapshot.title, snapshot });
  if (error) throw new Error("The link didn’t save. Try again.");
}

/** The copy behind a link, or null once the link is turned off. Throws only when it can't be asked. */
export async function fetchSharedReport(code: string): Promise<SharedReport | null> {
  if (!REPORT_CODE.test(code)) return null;
  const { data, error } = await supabase.rpc("fl_get_report_share", { p_code: code });
  if (error) throw new Error("Couldn’t load this report.");
  const report = SharedReport.safeParse(data);
  return report.success ? report.data : null;
}

/** Asked again each time the page opens or comes back to the front, so a link turned off stops showing the report. */
export function useSharedReport(code: string) {
  return useQuery({ queryKey: ["shared-report", code], queryFn: () => fetchSharedReport(code), retry: 1 });
}

export type ReportLink = { code: string; title: string; created_at: string };

/** The signed-in driver's own report links, newest first. */
export function useReportLinks() {
  const account = useAccount();
  const userId = account.status === "signedIn" ? account.userId : null;
  return useQuery({
    queryKey: ["report-links", userId],
    enabled: !!userId,
    queryFn: async (): Promise<ReportLink[]> => {
      const { data, error } = await supabase.from("fl2_report_shares").select("code,title,created_at").order("created_at", { ascending: false });
      if (error) throw new Error("Couldn’t load your report links.");
      return data;
    },
  });
}

export async function turnOffReportLink(code: string): Promise<void> {
  const { error } = await supabase.from("fl2_report_shares").delete().eq("code", code);
  if (error) throw new Error("The link didn’t turn off. Try again.");
}

/** Turning a link off, then the list again. */
export function useTurnOffReportLink() {
  const client = useQueryClient();
  return async (code: string) => {
    await turnOffReportLink(code);
    await client.invalidateQueries({ queryKey: ["report-links"] });
    await client.invalidateQueries({ queryKey: ["shared-report", code] });
  };
}
