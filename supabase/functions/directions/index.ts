// A quote's drive: miles, minutes and tolls from one place to another, for the calculated price.
//  - POST {"from": "...", "to": "...", "ask": true|false}: fare-sheet places or addresses picked from suggestions.
// Each place goes to Google by its kept place id (fl2_places), never by its words, so Google can't guess a place in
// another state. Without "ask" only a kept drive is given ({"none": true, "ready": ...} if none): Google is only asked
// when the driver presses Get price, on their own Google key (fl2_google_keys; the owner's falls back to the app's).
// "ready" says that press can ask: both places are pinned and the driver has a key.
// Google Routes gives the miles and the minutes at a weekday 11 AM (the hour the price formula was fitted to)
// and the E-ZPass tolls out and back, as the price list counts them (free maps have neither and price trips low),
// with the tolls of the trip itself (out) and of the drive back kept apart, so a rate counts each where it belongs.
// Answers are kept in fl2_directions for 30 days, for everyone, so a route asked again costs nothing; new routes are
// limited per phone.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const OWNER_KEY = Deno.env.get("GOOGLE_MAPS_KEY") ?? "";
const OWNER_ID = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
const METERS_PER_MILE = 1609.344;
const NEW_ROUTES_PER_HOUR = 150;
const KEEP_DAYS = 30;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Drive = { miles: number; minutes: number; tolls: number; tolls_out: number; tolls_back: number; polyline: string | null };
type Money = { units?: string; nanos?: number };

const seconds = (value: unknown) => (typeof value === "string" && /^\d+(\.\d+)?s$/.test(value) ? parseFloat(value) : 0);
const amount = (p: Money) => Number(p.units ?? 0) + Number(p.nanos ?? 0) / 1e9;
const cents = (value: number) => Math.round(value * 100) / 100;
/** The dollars of a tollInfo's estimated prices (one per currency; only dollars here). */
const tollsOf = (info: { estimatedPrice?: Money[] } | undefined) =>
  Array.isArray(info?.estimatedPrice) ? info.estimatedPrice.reduce((sum, p) => sum + amount(p), 0) : 0;

/** The next weekday at 16:00 UTC: 11 AM in New York in winter, noon in summer. */
function nextWeekdayLateMorning(now = new Date()): Date {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 16));
  while (at.getUTCDay() === 0 || at.getUTCDay() === 6) at.setUTCDate(at.getUTCDate() + 1);
  return at;
}

/** The signed-in driver's Google key: their own, else (the owner) the app's; empty when signed out or none. */
async function keyFor(request: Request): Promise<string> {
  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (!token) return "";
  const { data: user } = await db.auth.getUser(token);
  const driver = user?.user?.id;
  if (!driver) return "";
  const { data } = await db.from("fl2_google_keys").select("api_key").eq("user_id", driver).maybeSingle();
  return data?.api_key ?? (driver === OWNER_ID ? OWNER_KEY : "");
}

/** The toll passes Google prices tolls for, from Settings > Pricing: E-ZPass unless the owner set none. */
async function tollPasses(): Promise<string[]> {
  const { data } = await db.from("fl2_pricing").select("config").eq("id", 1).maybeSingle();
  return (data?.config as { tollPass?: string } | null)?.tollPass === "none" ? [] : ["US_NY_EZPASSNY", "US_NJ_EZPASSNJ"];
}

async function google(key: string, from: string, to: string): Promise<Drive | null> {
  // There and back in one call: the first leg is the trip; the tolls cover both ways, as the price list's do.
  const body = {
    origin: { placeId: from }, destination: { placeId: from }, intermediates: [{ placeId: to }],
    travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE", units: "IMPERIAL", regionCode: "us",
    departureTime: nextWeekdayLateMorning().toISOString(),
    extraComputations: ["TOLLS"], routeModifiers: { tollPasses: await tollPasses() },
  };
  const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.legs.duration,routes.legs.distanceMeters,routes.legs.polyline.encodedPolyline,routes.legs.travelAdvisory.tollInfo,routes.travelAdvisory.tollInfo" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(9000),
  });
  // Google answers a place it can't route to with a 400 or 404; that is a route not found. A bad key is not.
  if (response.status === 400 || response.status === 404) {
    const problem = await response.text();
    if (/api key/i.test(problem)) throw new Error("bad key");
    return null;
  }
  if (!response.ok) throw new Error("Google returned " + response.status);
  const data = await response.json();
  const leg = data?.routes?.[0]?.legs?.[0];
  if (!leg) return null;
  const back = data.routes[0].legs?.[1];
  // Each leg's own tolls: the trip out, and the drive back. Google leaves a leg's tollInfo out when it has none.
  const out = cents(tollsOf(leg.travelAdvisory?.tollInfo));
  const whole = cents(tollsOf(data.routes[0].travelAdvisory?.tollInfo));
  // The drive back is what the whole route's tolls leave after the trip out, so the two always add up to it.
  const tollsBack = back ? Math.max(0, cents(whole - out)) : 0;
  return {
    miles: Math.round((leg.distanceMeters ?? 0) / METERS_PER_MILE * 10) / 10,
    minutes: Math.round(seconds(leg.duration) / 60),
    tolls: whole,
    tolls_out: Math.min(out, whole),
    tolls_back: tollsBack,
    polyline: typeof leg.polyline?.encodedPolyline === "string" ? leg.polyline.encodedPolyline : null,
  };
}

const keyOf = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/** The kept place id of a fare-sheet place or a picked address, or null for words never pinned. */
async function pinOf(text: string): Promise<string | null> {
  const { data } = await db.from("fl2_places").select("place_id").eq("key", keyOf(text)).maybeSingle();
  return data?.place_id ?? null;
}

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
  let input: { from?: unknown; to?: unknown; ask?: unknown };
  try { input = await request.json(); } catch { return reply({ error: "bad request" }, 400); }
  const from = typeof input.from === "string" ? input.from.trim().slice(0, 250) : "";
  const to = typeof input.to === "string" ? input.to.trim().slice(0, 250) : "";
  if (!from || !to || keyOf(from) === keyOf(to)) return reply({ error: "bad request" }, 400);

  const [fromId, toId] = await Promise.all([pinOf(from), pinOf(to)]);
  const ready = !!fromId && !!toId && fromId !== toId;
  if (!ready) return input.ask === true ? reply({ error: "not found" }, 404) : reply({ none: true, ready: false });
  const route = "pid:" + fromId + " → pid:" + toId;
  const { data: kept } = await db.from("fl2_directions").select("miles, minutes, tolls, tolls_out, tolls_back, polyline, made_at").eq("route", route).maybeSingle();
  // A drive kept before the trip's tolls were split from the drive back's counts as not kept: Get price asks again.
  if (kept && kept.tolls_out != null && Date.now() - new Date(kept.made_at).getTime() < KEEP_DAYS * 86400_000) {
    return reply({
      miles: Number(kept.miles), minutes: kept.minutes, tolls: Number(kept.tolls ?? 0),
      tolls_out: Number(kept.tolls_out), tolls_back: Number(kept.tolls_back ?? 0), polyline: kept.polyline ?? null,
    });
  }
  const key = await keyFor(request);
  if (input.ask !== true) return reply({ none: true, ready: !!key });
  if (!key) return reply({ error: "no key" }, 403);
  if (await tooMany(request)) return reply({ error: "too many" }, 429);

  let drive: Drive | null;
  try { drive = await google(key, fromId, toId); } catch { return reply({ error: "maps unavailable" }, 502); }
  if (!drive) return reply({ error: "not found" }, 404);
  await db.from("fl2_directions").upsert({ route, ...drive, source: "google", made_at: new Date().toISOString() });
  return reply(drive);
});
