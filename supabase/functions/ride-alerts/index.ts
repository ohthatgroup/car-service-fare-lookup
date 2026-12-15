// Rides' drives and head-out alerts.
//  - {"kind":"key"}: the public key a phone subscribes to alerts with. The VAPID keys are made on the first call
//    and kept in fl2_push_keys, which only the service role reads.
//  - {"kind":"time","ride":id}, signed in: works out the driver's own ride now and saves it.
//  - Anything else, once a minute from pg_cron: works out rides not yet worked out (from ChatGPT, say); with a
//    Google key, works out again with the traffic of the hour the rides leaving within 90 minutes, every 15 minutes;
//    then sends "Head out now" for each ride whose leave time has come, once.
// Drives: with GOOGLE_MAPS_KEY (an Edge Function secret), Google Routes counts the traffic expected at that hour and
// gives the tolls (E-ZPass); without it, NYC GeoSearch / the Census find the places and OSRM times the drive,
// with no traffic and no tolls.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const GOOGLE = Deno.env.get("GOOGLE_MAPS_KEY") ?? "";
const AGENT = "FareLookup rides (farelookup.vercel.app)";
const METERS_PER_MILE = 1609.344;

type Leg = { minutes: number; miles: number };
type Timing = { legs: Leg[]; tolls: number | null; leave: Date | null; traffic: boolean };
type RideRow = { id: string; user_id: string; start_place: string; stops: unknown; end_place: string; first_stop_at: string | null };

async function getJson(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, headers: { "User-Agent": AGENT, Accept: "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(new URL(url).host + " returned " + response.status);
  return response.json();
}

/* ---------- Google Routes ---------- */
const seconds = (value: unknown) => (typeof value === "string" && /^\d+(\.\d+)?s$/.test(value) ? parseFloat(value) : 0);
const price = (p: { units?: string; nanos?: number }) => Number(p.units ?? 0) + Number(p.nanos ?? 0) / 1e9;

async function google(places: string[], departure: Date | null, tolls: boolean): Promise<{ legs: Leg[]; tolls: number | null }> {
  const at = (address: string) => ({ address });
  const body: Record<string, unknown> = {
    origin: at(places[0]), destination: at(places[places.length - 1]), intermediates: places.slice(1, -1).map(at),
    travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE_OPTIMAL", units: "IMPERIAL",
  };
  // Google only takes a time from now on; a past one means now.
  if (departure && departure.getTime() > Date.now() + 60_000) body.departureTime = departure.toISOString();
  if (tolls) { body.extraComputations = ["TOLLS"]; body.routeModifiers = { tollPasses: ["US_NY_EZPASSNY", "US_NJ_EZPASSNJ"] }; }
  const mask = "routes.legs.duration,routes.legs.distanceMeters" + (tolls ? ",routes.travelAdvisory.tollInfo" : "");
  const data = await getJson("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE, "X-Goog-FieldMask": mask }, body: JSON.stringify(body),
  });
  const route = data?.routes?.[0];
  if (!route?.legs) throw new Error("no route");
  const legs = route.legs.map((leg: { duration?: string; distanceMeters?: number }) => ({ minutes: Math.round(seconds(leg.duration) / 60), miles: Math.round((leg.distanceMeters ?? 0) / METERS_PER_MILE * 10) / 10 }));
  const estimated = route.travelAdvisory?.tollInfo?.estimatedPrice;
  return { legs, tolls: tolls ? Math.round((Array.isArray(estimated) ? estimated.reduce((sum: number, p: { units?: string; nanos?: number }) => sum + price(p), 0) : 0) * 100) / 100 : null };
}

/** Leave time for the first stop by `arrive`: the first leg with the traffic of that hour, asked twice so the hour is right. */
async function googleTiming(places: string[], arrive: Date | null): Promise<Timing> {
  let leave: Date | null = null;
  if (arrive) {
    let guess = new Date(arrive.getTime() - 30 * 60_000);
    for (let pass = 0; pass < 2; pass++) {
      const first = await google(places.slice(0, 2), guess, false);
      leave = new Date(arrive.getTime() - first.legs[0].minutes * 60_000);
      if (Math.abs(leave.getTime() - guess.getTime()) < 5 * 60_000) break;
      guess = leave;
    }
  }
  const whole = await google(places, leave, true);
  return { legs: whole.legs, tolls: whole.tolls, leave, traffic: true };
}

/* ---------- Free: NYC GeoSearch / Census + OSRM ---------- */
async function nycPlace(text: string): Promise<[number, number] | null> {
  const data = await getJson("https://geosearch.planninglabs.nyc/v2/search?size=1&text=" + encodeURIComponent(text));
  const feature = data?.features?.[0];
  const at = feature?.geometry?.coordinates;
  const props = feature?.properties ?? {};
  return Array.isArray(at) && props.layer === "address" && props.confidence >= 0.8 ? [Number(at[0]), Number(at[1])] : null;
}
async function censusPlace(text: string): Promise<[number, number] | null> {
  const data = await getJson("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=" + encodeURIComponent(text));
  const c = data?.result?.addressMatches?.[0]?.coordinates;
  return c && Number.isFinite(c.x) && Number.isFinite(c.y) ? [c.x, c.y] : null;
}
async function place(text: string) {
  try { const found = await nycPlace(text); if (found) return found; } catch { /* the next source */ }
  try { return await censusPlace(text); } catch { return null; }
}
async function freeTiming(places: string[], arrive: Date | null): Promise<Timing | { notFound: string }> {
  const points = await Promise.all(places.map(place));
  const missing = points.findIndex(point => !point);
  if (missing >= 0) return { notFound: places[missing] };
  const coords = (points as [number, number][]).map(p => p[0].toFixed(6) + "," + p[1].toFixed(6)).join(";");
  const data = await getJson("https://router.project-osrm.org/route/v1/driving/" + coords + "?overview=false");
  const route = data?.routes?.[0];
  if (data?.code !== "Ok" || !route) throw new Error("no route");
  const legs = route.legs.map((leg: { duration: number; distance: number }) => ({ minutes: Math.round(leg.duration / 60), miles: Math.round(leg.distance / METERS_PER_MILE * 10) / 10 }));
  return { legs, tolls: null, leave: arrive ? new Date(arrive.getTime() - legs[0].minutes * 60_000) : null, traffic: false };
}

/** Works out a ride's drive and saves it. A new leave time gets its own alert. */
async function timeRide(ride: RideRow): Promise<Record<string, unknown>> {
  const stops = Array.isArray(ride.stops) ? (ride.stops as unknown[]).map(String) : [];
  const places = [ride.start_place, ...stops, ride.end_place].map(text => String(text).slice(0, 200));
  const arrive = ride.first_stop_at ? new Date(ride.first_stop_at) : null;
  let timing: Timing | { notFound: string } | null = null;
  if (GOOGLE) { try { timing = await googleTiming(places, arrive); } catch { timing = null; } }
  timing ??= await freeTiming(places, arrive);
  const saved = "notFound" in timing
    ? { timed_at: new Date().toISOString() }
    : { leave_at: timing.leave?.toISOString() ?? null, legs: timing.legs, tolls: timing.tolls, traffic: timing.traffic, timed_at: new Date().toISOString(), alerted_at: null };
  await db.from("fl2_rides").update(saved).eq("id", ride.id);
  return "notFound" in timing ? { notFound: timing.notFound } : saved;
}

const RIDE = "id, user_id, start_place, stops, end_place, first_stop_at";

async function keys(): Promise<{ public_key: string; private_key: string }> {
  const { data } = await db.from("fl2_push_keys").select("public_key, private_key").eq("id", 1).maybeSingle();
  if (data) return data;
  const made = webpush.generateVAPIDKeys();
  // Two first calls at once keep whichever pair was saved first.
  await db.from("fl2_push_keys").upsert({ id: 1, public_key: made.publicKey, private_key: made.privateKey }, { onConflict: "id", ignoreDuplicates: true });
  const { data: saved, error } = await db.from("fl2_push_keys").select("public_key, private_key").eq("id", 1).single();
  if (error) throw new Error(error.message);
  return saved;
}

const clock = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

async function sendAlerts() {
  const vapid = await keys();
  webpush.setVapidDetails("https://farelookup.vercel.app", vapid.public_key, vapid.private_key);
  const now = Date.now();
  // Due now, or come due in the last ten minutes (a late minute still gets its alert), and not yet sent.
  const { data: rides } = await db.from("fl2_rides").select("id, user_id, leave_at, first_stop_at, stops, end_place")
    .eq("status", "upcoming").is("alerted_at", null)
    .lte("leave_at", new Date(now + 30_000).toISOString()).gte("leave_at", new Date(now - 10 * 60_000).toISOString());
  let sent = 0;
  for (const ride of rides ?? []) {
    const stops = Array.isArray(ride.stops) ? ride.stops as string[] : [];
    const payload = JSON.stringify({
      title: "Head out now",
      body: (stops[0] ?? ride.end_place) + (ride.first_stop_at ? " by " + clock(ride.first_stop_at) : ""),
      url: "/routes", tag: "ride-" + ride.id,
    });
    const { data: subs } = await db.from("fl2_push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", ride.user_id);
    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 600, urgency: "high" });
        sent++;
      } catch (failure) {
        // A phone that turned alerts off, or a subscription that ran out, is dropped.
        const status = (failure as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db.from("fl2_push_subscriptions").delete().eq("endpoint", sub.endpoint);
      }
    }
    await db.from("fl2_rides").update({ alerted_at: new Date().toISOString() }).eq("id", ride.id);
  }
  return { due: rides?.length ?? 0, sent };
}

Deno.serve(async req => {
  const body = await req.json().catch(() => ({})) as { kind?: string; ride?: string };
  if (body.kind === "key") return Response.json({ key: (await keys()).public_key });

  if (body.kind === "time") {
    // Only the driver's own ride, by the signed-in user's token.
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: user } = await db.auth.getUser(token);
    if (!user?.user) return new Response(null, { status: 401 });
    const { data: ride } = await db.from("fl2_rides").select(RIDE).eq("id", String(body.ride ?? "")).eq("user_id", user.user.id).maybeSingle();
    if (!ride) return new Response(null, { status: 404 });
    try { return Response.json(await timeRide(ride)); } catch (error) { return Response.json({ error: String(error) }, { status: 502 }); }
  }

  const now = Date.now();
  // Rides that came in without the app open (from ChatGPT, say), a few a minute.
  const { data: untimed } = await db.from("fl2_rides").select(RIDE).eq("status", "upcoming").is("timed_at", null).limit(5);
  for (const ride of untimed ?? []) { try { await timeRide(ride); } catch { /* next minute */ } }
  // With traffic to count, the rides leaving soon are worked out again every 15 minutes.
  if (GOOGLE) {
    const { data: soon } = await db.from("fl2_rides").select(RIDE).eq("status", "upcoming").is("alerted_at", null)
      .gte("leave_at", new Date(now).toISOString()).lte("leave_at", new Date(now + 90 * 60_000).toISOString())
      .lte("timed_at", new Date(now - 15 * 60_000).toISOString()).limit(5);
    for (const ride of soon ?? []) { try { await timeRide(ride); } catch { /* next minute */ } }
  }
  return Response.json({ timed: untimed?.length ?? 0, ...(await sendAlerts()) });
});
