// A quote's drive: miles, minutes and tolls from one place to another, for the calculated price.
//  - POST {"from": "...", "to": "..."}: fare-sheet places or street addresses, as the quote has them.
// Google Routes gives the miles and the minutes at a weekday 11 AM (the hour the price formula was fitted to)
// and the E-ZPass tolls out and back, as the price list counts them. It needs GOOGLE_MAPS_KEY, an Edge Function
// secret; without it the answer is 503 and the quote shows no calculated price, because free maps have no tolls
// and no traffic and would price trips low. Answers are kept in fl2_directions for 30 days, so a route asked
// again costs nothing, and new routes are limited per phone so the public quote can't run up the Google bill.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const GOOGLE = Deno.env.get("GOOGLE_MAPS_KEY") ?? "";
const METERS_PER_MILE = 1609.344;
const NEW_ROUTES_PER_HOUR = 150;
const KEEP_DAYS = 30;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Drive = { miles: number; minutes: number; tolls: number; polyline: string | null };

const seconds = (value: unknown) => (typeof value === "string" && /^\d+(\.\d+)?s$/.test(value) ? parseFloat(value) : 0);
const amount = (p: { units?: string; nanos?: number }) => Number(p.units ?? 0) + Number(p.nanos ?? 0) / 1e9;

/** The next weekday at 16:00 UTC: 11 AM in New York in winter, noon in summer. */
function nextWeekdayLateMorning(now = new Date()): Date {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 16));
  while (at.getUTCDay() === 0 || at.getUTCDay() === 6) at.setUTCDate(at.getUTCDate() + 1);
  return at;
}

async function google(from: string, to: string): Promise<Drive | null> {
  // There and back in one call: the first leg is the trip; the tolls cover both ways, as the price list's do.
  const body = {
    origin: { address: from }, destination: { address: from }, intermediates: [{ address: to }],
    travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", units: "IMPERIAL", regionCode: "us",
    departureTime: nextWeekdayLateMorning().toISOString(),
    extraComputations: ["TOLLS"], routeModifiers: { tollPasses: ["US_NY_EZPASSNY", "US_NJ_EZPASSNJ"] },
  };
  const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE, "X-Goog-FieldMask": "routes.legs.duration,routes.legs.distanceMeters,routes.legs.polyline.encodedPolyline,routes.travelAdvisory.tollInfo" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error("Google returned " + response.status);
  const data = await response.json();
  const leg = data?.routes?.[0]?.legs?.[0];
  if (!leg) return null;
  const estimated = data.routes[0].travelAdvisory?.tollInfo?.estimatedPrice;
  const tolls = Array.isArray(estimated) ? estimated.reduce((sum: number, p: { units?: string; nanos?: number }) => sum + amount(p), 0) : 0;
  return {
    miles: Math.round((leg.distanceMeters ?? 0) / METERS_PER_MILE * 10) / 10,
    minutes: Math.round(seconds(leg.duration) / 60),
    tolls: Math.round(tolls * 100) / 100,
    polyline: typeof leg.polyline?.encodedPolyline === "string" ? leg.polyline.encodedPolyline : null,
  };
}

const keyOf = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

async function tooMany(request: Request): Promise<boolean> {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const asker = await sha256("fl-directions:" + ip);
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("fl2_direction_asks").select("asker", { count: "exact", head: true }).eq("asker", asker).gte("asked_at", since);
  if ((count ?? 0) >= NEW_ROUTES_PER_HOUR) return true;
  await db.from("fl2_direction_asks").insert({ asker });
  // Now and then, clear asks older than a day.
  if (Math.random() < 0.02) await db.from("fl2_direction_asks").delete().lt("asked_at", new Date(Date.now() - 86400_000).toISOString());
  return false;
}

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
  let input: { from?: unknown; to?: unknown };
  try { input = await request.json(); } catch { return reply({ error: "bad request" }, 400); }
  const from = typeof input.from === "string" ? input.from.trim().slice(0, 250) : "";
  const to = typeof input.to === "string" ? input.to.trim().slice(0, 250) : "";
  if (!from || !to || keyOf(from) === keyOf(to)) return reply({ error: "bad request" }, 400);

  const route = keyOf(from) + " → " + keyOf(to);
  const { data: kept } = await db.from("fl2_directions").select("miles, minutes, tolls, polyline, made_at").eq("route", route).maybeSingle();
  // A route kept before lines were kept is asked again once, for its line.
  if (kept && Date.now() - new Date(kept.made_at).getTime() < KEEP_DAYS * 86400_000 && (kept.polyline || !GOOGLE)) {
    return reply({ miles: Number(kept.miles), minutes: kept.minutes, tolls: Number(kept.tolls ?? 0), polyline: kept.polyline ?? null });
  }
  if (!GOOGLE) return reply({ error: "no maps key" }, 503);
  if (await tooMany(request)) return reply({ error: "too many" }, 429);

  let drive: Drive | null;
  try { drive = await google(from, to); } catch { return reply({ error: "maps unavailable" }, 502); }
  if (!drive) return reply({ error: "not found" }, 404);
  await db.from("fl2_directions").upsert({ route, ...drive, source: "google", made_at: new Date().toISOString() });
  return reply(drive);
});
