import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../lib/supabase";
import type { Database } from "../../lib/database.types";
import { useAccount } from "../account";
import type { Report } from "./report";

import { REPORT_CODE, SharedReport, StoredReport, reportLinkFor, snapshotOf } from "./sharedReportModel";
import { ReportView } from "./reportView";
export { REPORT_CODE, SharedReport, StoredReport, reportLinkFor, snapshotOf, type SharedRow } from "./sharedReportModel";

export type ReportShareResult = "shared" | "copied" | "cancelled";

/**
 * One tap: the link is made on the phone, the share sheet opens at once, and the copy is saved alongside. Safari only
 * opens the share sheet straight from a tap, so nothing is awaited before navigator.share. Throws when the copy
 * can't be saved, since the link would lead nowhere.
 */
export async function shareReport(report: Report, origin = window.location.origin, customerKeys: readonly string[] | null = null): Promise<ReportShareResult> {
  // Checked as the link's page will read it, so a link never goes out to a page that can't show it.
  const snapshot = SharedReport.safeParse(snapshotOf(report));
  if (!snapshot.success) throw new Error("This report is too long for a link. Pick fewer days.");
  return shareSnapshot(snapshot.data, origin, customerKeys);
}

/** A report as picked, shared the same way. */
export async function shareView(view: ReportView, origin = window.location.origin, customerKeys: readonly string[] | null = null): Promise<ReportShareResult> {
  const snapshot = ReportView.safeParse(view);
  if (!snapshot.success) throw new Error("This report is too long for a link. Pick fewer days.");
  return shareSnapshot(snapshot.data, origin, customerKeys);
}

async function shareSnapshot(snapshot: StoredReport, origin: string, customerKeys: readonly string[] | null): Promise<ReportShareResult> {
  if (!navigator.onLine) throw new Error("No signal. Try again.");
  const code = crypto.randomUUID().replaceAll("-", "");
  const url = reportLinkFor(origin, code);
  const saved = saveReport(code, snapshot, customerKeys);
  if (navigator.share) {
    const opened = navigator.share({ title: snapshot.title, url }).then(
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

async function saveReport(code: string, snapshot: StoredReport, customerKeys: readonly string[] | null): Promise<void> {
  // Keys live next to the snapshot, never inside it: the old public RPC can read only the snapshot.
  const row: Database["public"]["Tables"]["fl2_report_shares"]["Insert"] = {
    code, title: snapshot.title, snapshot, ...(customerKeys?.length ? { live_customer_keys: [...customerKeys] } : {}),
  };
  const { error } = await supabase.from("fl2_report_shares").insert(row);
  if (error) throw new Error("The link didn’t save. Try again.");
}

/** The scoped report behind a link, or null once its owner turns it off. */
export async function fetchSharedReport(code: string): Promise<StoredReport | null> {
  if (!REPORT_CODE.test(code)) return null;
  // Vite's standalone development server has no Vercel functions; it can still show the saved snapshot.
  const data: unknown = await (async () => {
    if (import.meta.env.DEV) {
      const result = await supabase.rpc("fl_get_report_share", { p_code: code });
      if (result.error) throw new Error("Couldn’t load this report.");
      return result.data;
    }
    const response = await fetch("/api/report?data=1&code=" + encodeURIComponent(code), {
      cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("Couldn’t load this report.");
    return await response.json() as unknown;
  })();
  const report = StoredReport.safeParse(data);
  return report.success ? report.data : null;
}

/** Asked again each time the page opens or comes back to the front, so a link turned off stops showing the report. */
export function useSharedReport(code: string) {
  return useQuery({ queryKey: ["shared-report", code], queryFn: () => fetchSharedReport(code), retry: 1, refetchInterval: query => query.state.data?.live ? 60_000 : false });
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
