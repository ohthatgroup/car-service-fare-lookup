// Rides' drives and head-out alerts.
//  - {"kind":"key"}: the public key a phone subscribes to alerts with. The VAPID keys are made on the first call
//    and kept in fl2_push_keys, which only the service role reads.
//  - {"kind":"time","ride":id}, signed in: works out the driver's own ride now, on free maps, and saves it.
//  - {"kind":"time","ride":id,"traffic":true}, signed in: the driver pressed Check traffic: Google Routes, on their
//    own Google key, counts the traffic expected at that hour and gives the tolls (E-ZPass).
//  - {"kind":"on","endpoint":url}, signed in: a device just signed up; sends it one alert, so a device that says on is
//    one that alerts reach. {"kind":"test","endpoint":url} sends one of the driver's devices a test alert.
//  - Anything else, once a minute from pg_cron: works out rides not yet worked out (from ChatGPT, say), on free
//    maps, and looks again at rides still without a leave time; follows the flights of airport pickups (see
//    flight.ts); sends "Head out now" for each ride whose leave time has come, once; says so once when a ride has no
//    leave time; and in the morning says what the day before still owes.
// Each device gets only the kinds of alert switched on for it (kinds.ts).
// The app calls this from the browser, so every answer carries the CORS headers; without them the phone gets the
// answer and Safari throws it away.
// Free maps: airports and towns are known here (places.ts), NYC GeoSearch / the Census find street addresses, and
// OSRM times the drive, with no traffic and no tolls.
// Google is never asked without the driver's press, so nothing here can run up their bill.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import {
  CURB_MINUTES, arrivalStrip, callSign, departureStrip, dueForCheck, flightLeave, inWindow, miles, nextState, notices, parseNas, rideAirport,
  type Airport, type FlightState, type Nas, type Sighting,
} from "./flight.ts";
import { dayBefore, FLIGHT_KINDS, newYork, NOT_PAID_HOUR, notPaidNotice, RIDE_ALERT_OFF, rideLead, wants, type AlertKind } from "./kinds.ts";
import { homeAddress, homeName, isUnset, knownAddress, knownSpot, townOf, type Spot } from "./places.ts";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const OWNER_KEY = Deno.env.get("GOOGLE_MAPS_KEY") ?? "";
const OWNER_ID = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
const AGENT = "FareLookup rides (farelookup.vercel.app)";
const METERS_PER_MILE = 1609.344;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
/** A ride with no leave time is looked at again this often until its first stop, in case a lookup was down. */
const LOOK_AGAIN = 30 * 60_000;

/** One leg's drive. The first one also says when it's rough (a town's middle) and which base it's from when the ride had no start. */
type Leg = { minutes: number; miles: number; about?: true; from?: string };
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
/** Where a place is: an airport or a town at once; a street address by the free lookups, else the middle of its town. */
async function place(text: string): Promise<Spot | null> {
  if (isUnset(text)) return null;
  const known = knownSpot(text);
  if (known) return known;
  // A fare-sheet place ("Good Samaritan (Suffern NY)") is looked up by its kept address.
  const { data } = await db.from("fl2_places").select("address").eq("key", text.toLowerCase()).maybeSingle();
  const words = typeof data?.address === "string" && data.address ? data.address : text;
  const kept = words === text ? null : knownSpot(words);
  if (kept) return kept;
  const town = townOf(words);
  for (const look of [nycPlace, censusPlace]) {
    try {
      const at = await look(words);
      // A street by the same name in another town isn't the one.
      if (at && (!town || miles(at[1], at[0], town[1], town[0]) < 15)) return { at, about: false };
    } catch { /* the next source */ }
  }
  return town ? { at: town, about: true } : null;
}
async function drive(spots: Spot[]): Promise<Leg[]> {
  const coords = spots.map(({ at }) => at[0].toFixed(6) + "," + at[1].toFixed(6)).join(";");
  const data = await getJson("https://router.project-osrm.org/route/v1/driving/" + coords + "?overview=false");
  const route = data?.routes?.[0];
  if (data?.code !== "Ok" || !route) throw new Error("no route");
  return route.legs.map((leg: { duration: number; distance: number }) => ({ minutes: Math.round(leg.duration / 60), miles: Math.round(leg.distance / METERS_PER_MILE * 10) / 10 }));
}
/** The leave time needs only the start and the first stop; when a later place isn't found, just that first drive is kept. */
async function freeTiming(places: string[], arrive: Date | null): Promise<Timing | { notFound: string }> {
  const spots = await Promise.all(places.map(place));
  const [start, first] = spots;
  if (!start || !first) return { notFound: places[start ? 1 : 0] };
  const whole = spots.every(spot => spot != null);
  const legs = await drive(whole ? spots as Spot[] : [start, first]);
  if (start.about || first.about) legs[0].about = true;
  return { legs, tolls: null, leave: arrive ? new Date(arrive.getTime() - legs[0].minutes * 60_000) : null, traffic: false };
}

/** A driver's ride settings: minutes added before the leave time, how early the alert comes, landing to curb, and their own places. */
async function rideSettings(user: string): Promise<{ buffer: number; lead: number; curb: number; ownPlaces: unknown }> {
  const { data } = await db.from("calc_configs").select("config").eq("user_id", user).maybeSingle();
  const config = (data?.config ?? {}) as { leaveBufferMinutes?: unknown; alertLeadMinutes?: unknown; curbMinutes?: unknown; ownPlaces?: unknown };
  const minutes = (value: unknown, max: number, unset = 0) => (typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : unset);
  return { buffer: minutes(config.leaveBufferMinutes, 120), lead: minutes(config.alertLeadMinutes, 60), curb: minutes(config.curbMinutes, 120, CURB_MINUTES), ownPlaces: config.ownPlaces };
}

/** Works out a ride's drive and saves it: on Google with a key (a press of Check traffic), else on free maps. */
async function timeRide(ride: RideRow, key = ""): Promise<Record<string, unknown>> {
  const { buffer, ownPlaces } = await rideSettings(ride.user_id);
  const stops = Array.isArray(ride.stops) ? (ride.stops as unknown[]).map(String) : [];
  // A ride that came in without a start leaves from the driver's own base.
  const places = [ride.start_place, ...stops, ride.end_place].map((text, index) => knownAddress(String(text).slice(0, 200), ownPlaces, index === 0));
  const base = isUnset(ride.start_place) && homeAddress(ownPlaces) ? homeName(ownPlaces) : null;
  const arrive = ride.first_stop_at ? new Date(ride.first_stop_at) : null;
  let timing: Timing | { notFound: string } | null = null;
  if (key) {
    // The driver asked for Google: its answer, or a plain failure, never free maps in its place.
    if (isUnset(places[0])) return { error: "not found" };
    try { timing = await googleTiming(key, places, arrive); } catch { return { error: "not found" }; }
  }
  timing ??= await freeTiming(places, arrive);
  // The leave time comes earlier by the driver's buffer, to park and be there early.
  const leave = "notFound" in timing || !timing.leave ? null : new Date(timing.leave.getTime() - buffer * 60_000);
  if (!("notFound" in timing) && base) timing.legs[0].from = base;
  // Not found: no leave time, rather than the one for the places the ride had before a change.
  const saved = "notFound" in timing
    ? { leave_at: null, legs: null, tolls: null, traffic: false, timed_at: new Date().toISOString() }
    : { leave_at: leave?.toISOString() ?? null, legs: timing.legs, tolls: timing.tolls, traffic: timing.traffic, timed_at: new Date().toISOString(), alerted_at: null, no_leave_told_at: null };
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
      const kind = FLIGHT_KINDS[notice.key];
      if (kind) await push(ride.user_id, { title: notice.title, body: notice.body, tag: "flight-" + ride.id }, { kind });
    }
  }
  return { flights: checked };
}

const day = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
const clock = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

let vapidSet = false;
async function readyToPush() {
  if (vapidSet) return;
  const vapid = await keys();
  webpush.setVapidDetails("https://farelookup.vercel.app", vapid.public_key, vapid.private_key);
  vapidSet = true;
}

type Alert = { title: string; body?: string; url?: string; tag: string };

/** Sends an alert to the driver's devices that want its kind, or to one device whatever its switches say; one that turned notifications off is dropped. */
async function push(userId: string, alert: Alert, to: { kind: AlertKind } | { endpoint: string }): Promise<number> {
  await readyToPush();
  const payload = JSON.stringify({ url: "/routes", ...alert });
  let sent = 0;
  const devices = db.from("fl2_push_subscriptions").select("endpoint, p256dh, auth, alerts_on, alerts").eq("user_id", userId);
  const { data: subs } = await ("endpoint" in to ? devices.eq("endpoint", to.endpoint) : devices);
  for (const sub of subs ?? []) {
    if ("kind" in to && !wants(sub, to.kind)) continue;
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 600, urgency: "high" });
      sent++;
    } catch (failure) {
      const { statusCode: status, body } = failure as { statusCode?: number; body?: string };
      console.error("push failed", new URL(sub.endpoint).host, status ?? String(failure), String(body ?? "").slice(0, 200));
      if (status === 404 || status === 410) await db.from("fl2_push_subscriptions").delete().eq("endpoint", sub.endpoint);
    }
  }
  return sent;
}

async function sendAlerts() {
  const now = Date.now();
  // Due now (the lead minutes before the leave time), or come due in the last ten minutes (a late minute still gets its
  // alert), and not yet sent. Rides up to an hour off are read, since a lead can be up to an hour.
  const { data: upcoming } = await db.from("fl2_rides").select("id, user_id, leave_at, first_stop_at, stops, end_place, alert_minutes")
    .eq("status", "upcoming").is("alerted_at", null)
    .lte("leave_at", new Date(now + 60 * 60_000 + 30_000).toISOString()).gte("leave_at", new Date(now - 10 * 60_000).toISOString());
  const leads = new Map<string, number>();
  let due = 0;
  let sent = 0;
  for (const ride of upcoming ?? []) {
    if (!leads.has(ride.user_id)) leads.set(ride.user_id, (await rideSettings(ride.user_id)).lead);
    const lead = rideLead(ride.alert_minutes, leads.get(ride.user_id) ?? 0);
    if (lead == null) continue;
    const at = Date.parse(ride.leave_at) - lead * 60_000;
    if (at > now + 30_000 || at < now - 10 * 60_000) continue;
    due++;
    const stops = Array.isArray(ride.stops) ? ride.stops as string[] : [];
    const reached = await push(ride.user_id, {
      title: lead ? "Head out in " + lead + " min" : "Head out now",
      body: (stops[0] ?? ride.end_place) + (ride.first_stop_at ? " by " + clock(ride.first_stop_at) : ""), tag: "ride-" + ride.id,
    }, { kind: "headOut" });
    sent += reached;
    // One that reached no device is tried again each minute while it's still due.
    if (reached) await db.from("fl2_rides").update({ alerted_at: new Date().toISOString() }).eq("id", ride.id);
  }
  return { due, sent };
}

/** Tells the driver once about a ride to come that has no leave time, since no head-out alert will come for it. */
async function sendNoLeave() {
  const now = Date.now();
  // A couple of minutes after it was looked up, so a ride still being entered isn't told.
  const { data: rides } = await db.from("fl2_rides").select("id, user_id, first_stop_at, stops, end_place, alert_minutes")
    .eq("status", "upcoming").is("leave_at", null).is("no_leave_told_at", null)
    .lt("timed_at", new Date(now - 2 * 60_000).toISOString()).gt("first_stop_at", new Date(now).toISOString()).limit(20);
  let told = 0;
  for (const ride of rides ?? []) {
    if (ride.alert_minutes === RIDE_ALERT_OFF) continue;
    const stops = Array.isArray(ride.stops) ? ride.stops as string[] : [];
    const reached = await push(ride.user_id, {
      title: "No leave time", body: (stops[0] ?? ride.end_place) + " · " + day(ride.first_stop_at) + " " + clock(ride.first_stop_at), tag: "ride-" + ride.id,
    }, { kind: "noLeave" });
    if (reached) {
      told++;
      await db.from("fl2_rides").update({ no_leave_told_at: new Date().toISOString() }).eq("id", ride.id);
    }
  }
  return { noLeave: told };
}

/** In the morning, tells each device that wants it what the day before still owes, once a day. */
async function sendNotPaid() {
  const { date, hour } = newYork(Date.now());
  if (hour !== NOT_PAID_HOUR) return {};
  const { data } = await db.from("fl2_push_subscriptions").select("endpoint, user_id, alerts_on, alerts").or("not_paid_on.is.null,not_paid_on.lt." + date);
  const devices = (data ?? []).filter(device => wants(device, "notPaid"));
  let told = 0;
  for (const user of new Set(devices.map(device => device.user_id as string))) {
    const { data: jobs } = await db.from("fl2_jobs").select("id, fare, customer, pickup, destination").eq("user_id", user).eq("status", "completed").eq("business_date", dayBefore(date));
    if (!jobs?.length) continue;
    const { data: payments, error } = await db.from("fl2_payments").select("job_id, amount").eq("user_id", user).in("job_id", jobs.map(job => job.id));
    // Without the payments every ride would read as not paid; the next minute asks again.
    if (error) continue;
    const notice = notPaidNotice(jobs, payments);
    if (!notice) continue;
    for (const device of devices.filter(item => item.user_id === user)) {
      if (!await push(user, { ...notice, url: "/dashboard", tag: "not-paid-" + date }, { endpoint: device.endpoint })) continue;
      told++;
      await db.from("fl2_push_subscriptions").update({ not_paid_on: date }).eq("endpoint", device.endpoint);
    }
  }
  return { notPaid: told };
}

/** The signed-in user a request comes from. */
async function signedIn(req: Request) {
  const { data } = await db.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer /, ""));
  return data;
}

async function answer(req: Request): Promise<Response> {
  const body = await req.json().catch(() => ({})) as { kind?: string; ride?: string; traffic?: boolean; endpoint?: string };
  if (body.kind === "key") return Response.json({ key: (await keys()).public_key });

  if (body.kind === "on" || body.kind === "test") {
    const user = await signedIn(req);
    if (!user?.user) return new Response(null, { status: 401 });
    return Response.json({ sent: await push(user.user.id, body.kind === "on" ? { title: "Alerts are on", tag: "alerts-on" } : { title: "Test alert", tag: "alerts-test" }, { endpoint: String(body.endpoint ?? "-") }) });
  }

  if (body.kind === "time") {
    // Only the driver's own ride, by the signed-in user's token.
    const user = await signedIn(req);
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
  const now = Date.now();
  const again = "and(leave_at.is.null,timed_at.lt." + new Date(now - LOOK_AGAIN).toISOString() + ",first_stop_at.gt." + new Date(now).toISOString() + ")";
  const { data: untimed } = await db.from("fl2_rides").select(RIDE).eq("status", "upcoming").or("timed_at.is.null," + again)
    .order("timed_at", { ascending: true, nullsFirst: true }).limit(5);
  for (const ride of untimed ?? []) { try { await timeRide(ride); } catch { /* next minute */ } }
  const flights = await trackFlights().catch((error: unknown) => ({ flightError: String(error) }));
  const heads = await sendAlerts();
  // The two below never hold back a head-out alert.
  const noLeave = await sendNoLeave().catch((error: unknown) => ({ noLeaveError: String(error) }));
  const notPaid = await sendNotPaid().catch((error: unknown) => ({ notPaidError: String(error) }));
  return Response.json({ timed: untimed?.length ?? 0, ...flights, ...heads, ...noLeave, ...notPaid });
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const response = await answer(req);
  for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value);
  return response;
});
