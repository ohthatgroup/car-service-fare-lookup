// Places for the quote's pickup and drop-off: Google's suggestions as an address is typed, and the one picked is
// kept with its place id, so the drive goes to that exact spot.
//  - POST {"kind": "suggest", "input": "...", "session": "..."}: up to five suggestions near New York.
//  - POST {"kind": "pick", "placeId": "...", "label": "...", "session": "..."}: keeps the picked place. Asking
//    Google for its id ends the typing session, which makes the suggestions in it free; the id-only ask is free too.
//  - POST {"kind": "key", "key": "..."}: checks a driver's own Google key (Places and Routes both on) and keeps it.
//  - POST {"kind": "pin", "name": "...", "query": "..."}: once per fare-sheet place, while the sheet is being pinned.
//  - POST {"kind": "list"}: the owner only: every kept place, its label, address and kind. Asks Google nothing.
//  - POST {"kind": "forget", "key": "..."}: the owner only: forgets a picked address, so the next pick keeps it anew.
// Each driver asks Google on their own key (fl2_google_keys); the owner's falls back to GOOGLE_MAPS_KEY, an Edge
// Function secret. Without a key the answer is 403. Asks are limited per phone.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const OWNER_KEY = Deno.env.get("GOOGLE_MAPS_KEY") ?? "";
const OWNER_ID = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
const ASKS_PER_HOUR = 400;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
// Midtown Manhattan, as far out as Google allows: Brooklyn, Rockland, Orange and North Jersey come first.
const NEAR = { circle: { center: { latitude: 40.75, longitude: -73.98 }, radius: 50000 } };

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const keyOf = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

async function tooMany(request: Request): Promise<boolean> {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const asker = await sha256("fl-places:" + ip);
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("fl2_direction_asks").select("asker", { count: "exact", head: true }).eq("asker", asker).gte("asked_at", since);
  if ((count ?? 0) >= ASKS_PER_HOUR) return true;
  await db.from("fl2_direction_asks").insert({ asker });
  return false;
}

/** The signed-in driver, from the app's token, or null when signed out. */
async function driverOf(request: Request): Promise<string | null> {
  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data?.user?.id ?? null;
}

/** The Google key a driver asks with: their own, else (the owner) the app's. */
async function keyFor(driver: string | null): Promise<string> {
  if (!driver) return "";
  const { data } = await db.from("fl2_google_keys").select("api_key").eq("user_id", driver).maybeSingle();
  return data?.api_key ?? (driver === OWNER_ID ? OWNER_KEY : "");
}

async function google(key: string, url: string, init: RequestInit, mask: string) {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": mask, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Google returned " + response.status + ": " + (await response.text()).slice(0, 300));
  return response.json();
}

type Prediction = { placeId?: string; text?: { text?: string }; structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } } };
const plain = (label: string) => label.replace(/, USA$/, "");

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return reply({ error: "bad request" }, 400); }
  const session = text(input.session, 64);
  const driver = await driverOf(request);

  if (input.kind === "key") {
    if (!driver) return reply({ error: "sign in" }, 401);
    const key = text(input.key, 200);
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(key)) return reply({ error: "This isn’t a Google key." }, 400);
    if (await tooMany(request)) return reply({ error: "too many" }, 429);
    // Two free checks: a place search by id only, and a plain drive across Manhattan.
    const check = async (url: string, body: unknown, mask: string) => {
      const response = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": mask },
        body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
      });
      return response.ok ? null : (await response.json().catch(() => null))?.error?.status ?? String(response.status);
    };
    const places = await check("https://places.googleapis.com/v1/places:searchText", { textQuery: "Times Square, New York" }, "places.id");
    if (places) return reply({ error: places === "PERMISSION_DENIED" ? "Places API is off for this key." : "Google didn’t take this key." }, 400);
    const routes = await check("https://routes.googleapis.com/directions/v2:computeRoutes", {
      origin: { location: { latLng: { latitude: 40.758, longitude: -73.9855 } } },
      destination: { location: { latLng: { latitude: 40.7484, longitude: -73.9857 } } }, travelMode: "DRIVE",
    }, "routes.distanceMeters");
    if (routes) return reply({ error: routes === "PERMISSION_DENIED" ? "Routes API is off for this key." : "Google didn’t take this key." }, 400);
    const { error } = await db.from("fl2_google_keys").upsert({ user_id: driver, api_key: key, created_at: new Date().toISOString() });
    if (error) return reply({ error: "Couldn’t save the key. Try again." }, 500);
    return reply({ ok: true });
  }

  const google_key = input.kind === "pin" ? OWNER_KEY : await keyFor(driver);
  if (!google_key) return reply({ error: "no key" }, 403);

  if (input.kind === "suggest") {
    const typed = text(input.input, 200);
    if (typed.length < 3) return reply({ suggestions: [] });
    if (await tooMany(request)) return reply({ error: "too many" }, 429);
    try {
      const data = await google(google_key, "https://places.googleapis.com/v1/places:autocomplete", {
        method: "POST",
        body: JSON.stringify({ input: typed, includedRegionCodes: ["us"], locationBias: NEAR, ...(session ? { sessionToken: session } : {}) }),
      }, "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat");
      const suggestions = ((data?.suggestions ?? []) as { placePrediction?: Prediction }[]).flatMap(s => {
        const p = s.placePrediction;
        const full = p?.text?.text;
        if (!p?.placeId || !full) return [];
        return [{ placeId: p.placeId, label: plain(full), main: p.structuredFormat?.mainText?.text ?? full, secondary: plain(p.structuredFormat?.secondaryText?.text ?? "") }];
      }).slice(0, 5);
      return reply({ suggestions });
    } catch (error) {
      console.error(String(error));
      return reply({ error: "maps unavailable" }, 502);
    }
  }

  if (input.kind === "pick") {
    const placeId = text(input.placeId, 300);
    const label = text(input.label, 250);
    if (!placeId || !label || !/^[A-Za-z0-9_-]+$/.test(placeId)) return reply({ error: "bad request" }, 400);
    if (await tooMany(request)) return reply({ error: "too many" }, 429);
    try {
      // The id-only ask: free, and it closes the session the suggestions were made in.
      const data = await google(google_key, "https://places.googleapis.com/v1/places/" + placeId + (session ? "?sessionToken=" + encodeURIComponent(session) : ""), { method: "GET" }, "id");
      const id = typeof data?.id === "string" ? data.id : placeId;
      const key = keyOf(label);
      const { data: kept } = await db.from("fl2_places").select("kind").eq("key", key).maybeSingle();
      // A fare-sheet place keeps its pin; a picked address takes the newest pick.
      if (kept?.kind !== "sheet") await db.from("fl2_places").upsert({ key, label, place_id: id, kind: "picked", made_at: new Date().toISOString() });
      return reply({ label });
    } catch (error) {
      console.error(String(error));
      return reply({ error: "maps unavailable" }, 502);
    }
  }

  if (input.kind === "list") {
    if (driver !== OWNER_ID) return reply({ error: "owner only" }, 403);
    const { data, error } = await db.from("fl2_places").select("key, label, address, kind").order("label");
    if (error) return reply({ error: "unavailable" }, 502);
    return reply({ places: data ?? [] });
  }

  if (input.kind === "forget") {
    if (driver !== OWNER_ID) return reply({ error: "owner only" }, 403);
    const key = text(input.key, 260);
    if (!key) return reply({ error: "bad request" }, 400);
    // Only a picked address: a fare-sheet place's pin stays.
    const { error } = await db.from("fl2_places").delete().eq("key", key).eq("kind", "picked");
    if (error) return reply({ error: "unavailable" }, 502);
    return reply({ forgotten: key });
  }

  if (input.kind === "pin") {
    // Only a fare-sheet place that has no pin yet, so this can't be used to run up asks.
    const name = text(input.name, 250);
    const query = text(input.query, 250);
    if (!name || !query) return reply({ error: "bad request" }, 400);
    const { count } = await db.from("fares").select("id", { count: "exact", head: true }).or(`from_place.eq."${name.replace(/"/g, '""')}",to_place.eq."${name.replace(/"/g, '""')}"`);
    if (!count) return reply({ error: "not a sheet place" }, 400);
    const { data: kept } = await db.from("fl2_places").select("key").eq("key", keyOf(name)).maybeSingle();
    if (kept) return reply({ error: "pinned already" }, 409);
    try {
      const data = await google(google_key, "https://places.googleapis.com/v1/places:searchText", {
        method: "POST", body: JSON.stringify({ textQuery: query, regionCode: "us", locationBias: NEAR, pageSize: 1 }),
      }, "places.id,places.formattedAddress,places.displayName");
      const place = data?.places?.[0];
      if (!place?.id) return reply({ error: "not found" }, 404);
      const address = plain(String(place.formattedAddress ?? ""));
      await db.from("fl2_places").insert({ key: keyOf(name), label: name, place_id: place.id, address, kind: "sheet" });
      return reply({ name, address, place: place.displayName?.text ?? null });
    } catch (error) {
      console.error(String(error));
      return reply({ error: "maps unavailable" }, 502);
    }
  }

  return reply({ error: "bad request" }, 400);
});
