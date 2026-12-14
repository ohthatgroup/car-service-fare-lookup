import { liveReportFrom } from "../server/liveRentalReport";
import { REPORT_CODE, SharedReport } from "../src/features/today/sharedReportModel";
/* Shared report previews and the read-only report data, scoped by the existing share code. */
const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";
type Request = { method?: string; headers: { host?: string }; query?: { code?: unknown; data?: unknown } };
type Response = {
  setHeader(name: string, value: string): void;
  status(code: number): Response;
  send(body: string): void;
  json(body: unknown): void;
};

function esc(s: string){
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
async function rpc(name: string, code: string, readKey?: string): Promise<unknown> {
  const r = await fetch(SB + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json",
      ...(readKey ? { "X-FareLookup-Report-Key": readKey } : {}) },
    body: JSON.stringify({ p_code: code }),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok) throw new Error("Report lookup failed");
  return await r.json();
}

async function frozenReport(code: string): Promise<SharedReport | null> {
  const report = SharedReport.safeParse(await rpc("fl_get_report_share", code));
  return report.success ? { ...report.data, live: false } : null;
}

async function currentReport(code: string): Promise<SharedReport | null> {
  // Never put this key in a VITE_* variable or bundle it in the browser. Missing rollout config leaves old links working.
  const key = process.env.FARELOOKUP_REPORT_READ_KEY;
  if (key) {
    try {
      return liveReportFrom(await rpc("fl_read_live_rental_report", code, key));
    } catch { /* New migration or live read unavailable: show the old report with its original date. */ }
  }
  return frozenReport(code);
}

export default async function handler(req: Request, res: Response) {
  const host = req.headers.host || "farelookup.vercel.app";
  const origin = "https://" + host;
  const code = typeof req.query?.code === "string" ? req.query.code.toLowerCase() : "";
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.query?.data === "1") {
    res.setHeader("Cache-Control", "private, no-store");
    if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed." });
    try {
      return res.status(200).json(REPORT_CODE.test(code) ? await currentReport(code) : null);
    } catch {
      return res.status(502).json({ error: "Couldn’t load this report." });
    }
  }
  // Messaging apps can cache an old preview indefinitely. New previews link to the report instead of showing a stale total.
  let report: SharedReport | null = null;
  if (REPORT_CODE.test(code)) {
    try { report = await frozenReport(code); } catch { /* The report page shows an error if its read fails. */ }
  }
  const title = report ? "Report · " + String(report.title).slice(0, 120) : "FareLookup report";
  const description = "Open in FareLookup to see this report.";
  const og = new URLSearchParams({ a: "Report", r: title });
  const page = origin + "/report/" + (REPORT_CODE.test(code) ? code : "missing");
  const html = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
    "<title>" + esc(title) + "</title>" +
    "<meta name=\"robots\" content=\"noindex\">" +
    "<meta property=\"og:type\" content=\"website\">" +
    "<meta property=\"og:title\" content=\"" + esc(title) + "\">" +
    "<meta property=\"og:description\" content=\"" + esc(description) + "\">" +
    "<meta property=\"og:image\" content=\"" + esc(origin + "/ogimg?" + og.toString()) + "\">" +
    "<meta property=\"og:image:width\" content=\"1200\">" +
    "<meta property=\"og:image:height\" content=\"630\">" +
    "<meta name=\"twitter:card\" content=\"summary_large_image\">" +
    "<meta http-equiv=\"refresh\" content=\"0;url=" + esc(page) + "\">" +
    "</head><body style=\"font-family:-apple-system,sans-serif;text-align:center;padding:40px\">" +
    "<p><a href=\"" + esc(page) + "\">" + esc(title) + "</a></p>" +
    "</body></html>";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(html);
}
