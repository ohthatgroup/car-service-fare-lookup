"use strict";
/* A shared report's link: the preview a messaging app shows (the period and take-home), then the report itself.
   The copy is read by its code through fl_get_report_share; a link that was turned off still opens the page, which says so. */
const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";
const CODE = /^[a-f0-9]{32}$/;

function esc(s){
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
/* "$1,020", "$85.50", "-$12.50", as the app writes money. */
function money(n){
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const text = Number.isInteger(v) ? String(Math.abs(v)) : Math.abs(v).toFixed(2);
  const parts = text.split(".");
  return (v < 0 ? "-$" : "$") + parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (parts[1] ? "." + parts[1] : "");
}
async function snapshot(code){
  const r = await fetch(SB + "/rest/v1/rpc/fl_get_report_share", {
    method: "POST",
    headers: { "apikey": KEY, "Authorization": "Bearer " + KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_code: code })
  });
  if(!r.ok) return null;
  const body = await r.json();
  return body && typeof body === "object" && typeof body.title === "string" ? body : null;
}

module.exports = async (req, res) => {
  const host = req.headers.host || "farelookup.vercel.app";
  const origin = "https://" + host;
  const code = String((req.query || {}).code || "").toLowerCase();
  let report = null;
  if(CODE.test(code)){
    try { report = await snapshot(code); } catch(e){ /* the page itself says what's wrong */ }
  }
  const title = report ? "Report · " + String(report.title).slice(0, 120) : "FareLookup report";
  const takeHome = report && Number.isFinite(report.takeHome) ? money(report.takeHome) : "";
  const description = takeHome ? "Take-home " + takeHome + (Number.isFinite(report.gross) ? " of " + money(report.gross) : "") : "FareLookup";
  const og = new URLSearchParams({ a: takeHome || "Report", r: title });
  const page = origin + "/report/" + (CODE.test(code) ? code : "missing");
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
  res.setHeader("Cache-Control", "public, max-age=60");
  res.setHeader("X-Robots-Tag", "noindex");
  res.status(200).send(html);
};
