// Rides' drives and head-out alerts.
//  - {"kind":"key"}: the public key a phone subscribes to alerts with. The VAPID keys are made on the first call
//    and kept in fl2_push_keys, which only the service role reads.
//  - {"kind":"time","ride":id}, signed in: works out the driver's own ride now, on free maps, and saves it.
//  - {"kind":"time","ride":id,"traffic":true}, signed in: the driver pressed Check traffic: Google Routes, on their
//    own Google key, counts the traffic expected at that hour and gives the tolls (E-ZPass).
//  - Anything else, once a minute from pg_cron: works out rides not yet worked out (from ChatGPT, say), on free
//    maps; follows the flights of airport pickups (see flight.ts); then sends "Head out now" for each ride whose
//    leave time has come, once.
// Free maps: NYC GeoSearch / the Census find the places and OSRM times the drive, with no traffic and no tolls.
// Google is never asked without the driver's press, so nothing here can run up their bill.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import {
  CURB_MINUTES, arrivalStrip, callSign, departureStrip, dueForCheck, flightLeave, inWindow, miles, nextState, notices, parseNas, rideAirport,
  type Airport, type FlightState, type Nas, type Sighting,
} from "./flight.ts";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const OWNER_KEY = Deno.env.get("GOOGLE_MAPS_KEY") ?? "";
const OWNER_ID = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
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

/** A place the driver picked or a fare-sheet place goes to Google by its kept place id; anything else by its words. */
async function waypoint(text: string): Promise<Record<string, string>> {
  const { data } = await db.from("fl2_places").select("place_id").eq("key", text.trim().replace(/\s+/g, " ").toLowerCase()).maybeSingle();
  return data?.place_id ? { placeId: data.place_id } : { address: text };
}

/** The toll passes Google prices tolls for, from Settings > Pricing: E-ZPass unless the owner set none. */
async function tollPasses(): Promise<string[]> {
  const { data } = await db.from("fl2_pricing").select("config").eq("id", 1).maybeSingle();
  return (data?.config as { tollPass?: string } | null)?.tollPass === "none" ? [] : ["US_NY_EZPASSNY", "US_NJ_EZPASSNJ"];
}

async function google(key: string, places: string[], departure: Date | null, tolls: boolean): Promise<{ legs: Leg[]; tolls: number | null }> {
  const points = await Promise.all(places.map(waypoint));
  const body: Record<string, unknown> = {
    origin: points[0], destination: points[points.length - 1], intermediates: points.slice(1, -1),
    travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE_OPTIMAL", units: "IMPERIAL",
  };
  // Google only takes a time from now on; a past one means now.
  if (departure && departure.getTime() > Date.now() + 60_000) body.departureTime = departure.toISOString();
  if (tolls) { body.extraComputations = ["TOLLS"]; body.routeModifiers = { tollPasses: await tollPasses() }; }
  const mask = "routes.legs.duration,routes.legs.distanceMeters" + (tolls ? ",routes.travelAdvisory.tollInfo" : "");
  const data = await getJson("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": mask }, body: JSON.stringify(body),
  });
  const route = data?.routes?.[0];
  if (!route?.legs) throw new Error("no route");
  const legs = route.legs.map((leg: { duration?: string; distanceMeters?: number }) => ({ minutes: Math.round(seconds(leg.duration) / 60), miles: Math.round((leg.distanceMeters ?? 0) / METERS_PER_MILE * 10) / 10 }));
  const estimated = route.travelAdvisory?.tollInfo?.estimatedPrice;
  return { legs, tolls: tolls ? Math.round((Array.isArray(estimated) ? estimated.reduce((sum: number, p: { units?: string; nanos?: number }) => sum + price(p), 0) : 0) * 100) / 100 : null };
}

/** Leave time for the first stop by `arrive`: the first leg with the traffic of that hour, asked twice so the hour is right. */
async function googleTiming(key: string, places: string[], arrive: Date | null): Promise<Timing> {
  let leave: Date | null = null;
  if (arrive) {
    let guess = new Date(arrive.getTime() - 30 * 60_000);
    for (let pass = 0; pass < 2; pass++) {
      const first = await google(key, places.slice(0, 2), guess, false);
      leave = new Date(arrive.getTime() - first.legs[0].minutes * 60_000);
      if (Math.abs(leave.getTime() - guess.getTime()) < 5 * 60_000) break;
      guess = leave;
    }
  }
  const whole = await google(key, places, leave, true);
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

/** A driver's ride settings: minutes added before the leave time, how early the alert comes, and landing to curb. */
async function rideSettings(user: string): Promise<{ buffer: number; lead: number; curb: number }> {
  const { data } = await db.from("calc_configs").select("config").eq("user_id", user).maybeSingle();
  const config = (data?.config ?? {}) as { leaveBufferMinutes?: unknown; alertLeadMinutes?: unknown; curbMinutes?: unknown };
  const minutes = (value: unknown, max: number, unset = 0) => (typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : unset);
  return { buffer: minutes(config.leaveBufferMinutes, 120), lead: minutes(config.alertLeadMinutes, 60), curb: minutes(config.curbMinutes, 120, CURB_MINUTES) };
}

/** Works out a ride's drive and saves it: on Google with a key (a press of Check traffic), else on free maps. */
async function timeRide(ride: RideRow, key = ""): Promise<Record<string, unknown>> {
  const stops = Array.isArray(ride.stops) ? (ride.stops as unknown[]).map(String) : [];
  const places = [ride.start_place, ...stops, ride.end_place].map(text => String(text).slice(0, 200));
  const arrive = ride.first_stop_at ? new Date(ride.first_stop_at) : null;
  let timing: Timing | { notFound: string } | null = null;
  if (key) {
    // The driver asked for Google: its answer, or a plain failure, never free maps in its place.
    try { timing = await googleTiming(key, places, arrive); } catch { return { error: "not found" }; }
  }
  timing ??= await freeTiming(places, arrive);
  // The leave time comes earlier by the driver's buffer, to park and be there early.
  const { buffer } = await rideSettings(ride.user_id);
  const leave = "notFound" in timing || !timing.leave ? null : new Date(timing.leave.getTime() - buffer * 60_000);
  const saved = "notFound" in timing
    ? { timed_at: new Date().toISOString() }
    : { leave_at: leave?.toISOString() ?? null, legs: timing.legs, tolls: timing.tolls, traffic: timing.traffic, timed_at: new Date().toISOString(), alerted_at: null };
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


/* ---------- Flights: adsb.lol (ODbL) and the FAA's airport status, both free ---------- */
const NAS_URL = "https://nasstatus.faa.gov/api/airport-status-information";
const FLIGHT_RIDE = "id, user_id, start_place, stops, end_place, first_stop_at, legs, leave_at, flight, flight_departs_at, flight_state, flight_checked_at";
const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : null);

type AdsbPlane = { lat?: unknown; lon?: unknown; alt_baro?: unknown; gs?: unknown };

/** The route adsb.lol keeps for a call sign, as the leg into this airport when it lists one. */
async function routeOf(call: string, lat: number, lon: number, airport: Airport): Promise<{ from: string; to: string } | null> {
  try {
    const data = await getJson("https://api.adsb.lol/api/0/routeset", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planes: [{ callsign: call, lat, lng: lon }] }),
    });
    const entry = Array.isArray(data) ? data[0] : null;
    if (!entry || entry.plausible === false || entry.plausible === 0) return null;
    const codes = String(entry._airport_codes_iata ?? "").split("-").filter(code => /^[A-Z0-9]{3}$/.test(code));
    if (codes.length < 2) return null;
    const into = codes.indexOf(airport.code);
    const before = codes[into - 1];
    if (into > 0 && before) return { from: before, to: airport.code };
    const [first = "", last = ""] = [codes[0], codes[codes.length - 1]];
    return { from: first, to: last };
  } catch { return null; }
}

/** One look at the plane flying under this call sign; the one nearest the airport when more than one shows. */
async function lookFor(call: string, airport: Airport, prev: FlightState | null): Promise<Sighting> {
  const data = await getJson("https://api.adsb.lol/v2/callsign/" + call);
  const planes = (Array.isArray(data?.ac) ? data.ac as AdsbPlane[] : [])
    .filter((plane): plane is AdsbPlane & { lat: number; lon: number } => typeof plane.lat === "number" && typeof plane.lon === "number")
    .sort((a, b) => miles(a.lat, a.lon, airport.lat, airport.lon) - miles(b.lat, b.lon, airport.lat, airport.lon));
  const plane = planes[0];
  if (!plane) return { found: false };
  // The route is looked up until the flight's start is known; it tells this flight from the plane's earlier trip.
  const route = prev?.origin && prev.phase !== "waiting" ? null : await routeOf(call, plane.lat, plane.lon, airport);
  return { found: true, ground: plane.alt_baro === "ground", lat: plane.lat, lon: plane.lon, knots: Number(plane.gs) || 0, route };
}

/** Follows each airport pickup's flight in its window, keeps where it stands on the ride, moves the leave time and tells the driver. */
async function trackFlights() {
  const now = Date.now();
  const { data: rides } = await db.from("fl2_rides").select(FLIGHT_RIDE).eq("status", "upcoming").not("flight", "is", null);
  const live = (rides ?? []).filter(ride => inWindow(ms(ride.flight_departs_at), ms(ride.first_stop_at), now)
    && dueForCheck(ride.flight_state as FlightState | null, ms(ride.flight_checked_at), now));
  if (!live.length) return { flights: 0 };
  let nas: Nas | null = null;
  try {
    const response = await fetch(NAS_URL, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(9000) });
    if (response.ok) nas = parseNas(await response.text());
  } catch { /* the strips wait for the next look */ }
  let checked = 0;
  for (const ride of live) {
    const stops = Array.isArray(ride.stops) ? (ride.stops as unknown[]).map(String) : [];
    const found = rideAirport(ride.start_place, stops, ride.end_place);
    const call = callSign(String(ride.flight));
    if (!found || !call) continue;
    const prev = ride.flight_state as FlightState | null;
    let look: Sighting;
    try { look = await lookFor(call, found.airport, prev); } catch { continue; }
    checked++;
    const departsAt = ms(ride.flight_departs_at);
    let next = nextState(prev, look, { airport: found.airport, departsAt, now });
    if (nas) next = { ...next, hold: arrivalStrip(nas, found.airport), originDelay: next.origin ? departureStrip(nas, next.origin) : null };
    const update: Record<string, unknown> = { flight_checked_at: new Date(now).toISOString() };
    // The leave time moves with the landing only when the airport is the first stop, the one the leave time is for.
    let leave: number | null = null;
    const legs = Array.isArray(ride.legs) ? ride.legs as { minutes?: unknown }[] : [];
    if (found.index === 1 && ride.first_stop_at && legs[0]) {
      const { buffer, curb } = await rideSettings(ride.user_id);
      leave = flightLeave(next, { firstStopAt: Date.parse(ride.first_stop_at), firstLegMinutes: Number(legs[0].minutes) || 0, bufferMinutes: buffer, curbMinutes: curb });
      if (leave != null && (!ride.leave_at || Math.abs(Date.parse(ride.leave_at) - leave) >= 60_000)) update.leave_at = new Date(leave).toISOString();
    }
    const told = notices(String(ride.flight), prev, next, leave, departsAt, at => clock(new Date(at).toISOString()));
    update.flight_state = told.state;
    await db.from("fl2_rides").update(update).eq("id", ride.id);
    for (const notice of told.notices) {
      await push(ride.user_id, JSON.stringify({ title: notice.title, body: notice.body, url: "/routes", tag: "flight-" + ride.id }));
    }
  }
  return { flights: checked };
}

const clock = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

let vapidSet = false;
async function readyToPush() {
  if (vapidSet) return;
  const vapid = await keys();
  webpush.setVapidDetails("https://farelookup.vercel.app", vapid.public_key, vapid.private_key);
  vapidSet = true;
}

/** Sends a notification to each of the driver's phones; a phone that turned alerts off is dropped. */
async function push(userId: string, payload: string): Promise<number> {
  await readyToPush();
  let sent = 0;
  const { data: subs } = await db.from("fl2_push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId);
  for (const sub of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 600, urgency: "high" });
      sent++;
    } catch (failure) {
      const status = (failure as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from("fl2_push_subscriptions").delete().eq("endpoint", sub.endpoint);
    }
  }
  return sent;
}

async function sendAlerts() {
  await readyToPush();
  const now = Date.now();
  // Due now (the driver's lead minutes before the leave time), or come due in the last ten minutes (a late minute
  // still gets its alert), and not yet sent. Rides up to an hour off are read, since a lead can be up to an hour.
  const { data: upcoming } = await db.from("fl2_rides").select("id, user_id, leave_at, first_stop_at, stops, end_place")
    .eq("status", "upcoming").is("alerted_at", null)
    .lte("leave_at", new Date(now + 60 * 60_000 + 30_000).toISOString()).gte("leave_at", new Date(now - 10 * 60_000).toISOString());
  const leads = new Map<string, number>();
  const rides = [];
  for (const ride of upcoming ?? []) {
    if (!leads.has(ride.user_id)) leads.set(ride.user_id, (await rideSettings(ride.user_id)).lead);
    const due = Date.parse(ride.leave_at) - (leads.get(ride.user_id) ?? 0) * 60_000;
    if (due <= now + 30_000 && due >= now - 10 * 60_000) rides.push(ride);
  }
  let sent = 0;
  for (const ride of rides) {
    const stops = Array.isArray(ride.stops) ? ride.stops as string[] : [];
    const lead = leads.get(ride.user_id) ?? 0;
    const payload = JSON.stringify({
      title: lead ? "Head out in " + lead + " min" : "Head out now",
      body: (stops[0] ?? ride.end_place) + (ride.first_stop_at ? " by " + clock(ride.first_stop_at) : ""),
      url: "/routes", tag: "ride-" + ride.id,
    });
    sent += await push(ride.user_id, payload);
    await db.from("fl2_rides").update({ alerted_at: new Date().toISOString() }).eq("id", ride.id);
  }
  return { due: rides.length, sent };
}

Deno.serve(async req => {
  const body = await req.json().catch(() => ({})) as { kind?: string; ride?: string; traffic?: boolean };
  if (body.kind === "key") return Response.json({ key: (await keys()).public_key });

  if (body.kind === "time") {
    // Only the driver's own ride, by the signed-in user's token.
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: user } = await db.auth.getUser(token);
    if (!user?.user) return new Response(null, { status: 401 });
    const { data: ride } = await db.from("fl2_rides").select(RIDE).eq("id", String(body.ride ?? "")).eq("user_id", user.user.id).maybeSingle();
    if (!ride) return new Response(null, { status: 404 });
    let key = "";
    if (body.traffic === true) {
      const { data: own } = await db.from("fl2_google_keys").select("api_key").eq("user_id", user.user.id).maybeSingle();
      key = own?.api_key ?? (user.user.id === OWNER_ID ? OWNER_KEY : "");
      if (!key) return Response.json({ error: "no key" }, { status: 403 });
    }
    try {
      const timed = await timeRide(ride, key);
      return "error" in timed ? Response.json(timed, { status: 404 }) : Response.json(timed);
    } catch (error) { return Response.json({ error: String(error) }, { status: 502 }); }
  }

  // Rides that came in without the app open (from ChatGPT, say), a few a minute.
  const { data: untimed } = await db.from("fl2_rides").select(RIDE).eq("status", "upcoming").is("timed_at", null).limit(5);
  for (const ride of untimed ?? []) { try { await timeRide(ride); } catch { /* next minute */ } }
  const flights = await trackFlights().catch((error: unknown) => ({ flightError: String(error) }));
  return Response.json({ timed: untimed?.length ?? 0, ...flights, ...(await sendAlerts()) });
});
