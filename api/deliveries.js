"use strict";
/* Address lookup and street routing for a delivery run, for a signed-in driver only.
   Addresses: NYC's own address search first (NYC Planning GeoSearch), then the U.S. Census geocoder for anywhere else.
   Streets: OSRM over OpenStreetMap, which knows one-way streets. */
const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";
const OSRM = "https://router.project-osrm.org";
const AGENT = "FareLookup deliveries (farelookup.vercel.app)";
const MAX_ADDRESSES = 40;
const MAX_POINTS = 100;

async function getJson(url){
  const response = await fetch(url,{headers:{"User-Agent":AGENT,Accept:"application/json"},redirect:"follow",signal:AbortSignal.timeout(9000)});
  if(!response.ok) throw new Error(new URL(url).host + " returned " + response.status);
  return response.json();
}

/** One address to [lng, lat] and the address as matched, or null. */
async function nycAddress(text,near){
  const focus = near ? "&focus.point.lon=" + near[0].toFixed(5) + "&focus.point.lat=" + near[1].toFixed(5) : "";
  const data = await getJson("https://geosearch.planninglabs.nyc/v2/search?size=1" + focus + "&text=" + encodeURIComponent(text));
  const feature = Array.isArray(data?.features) ? data.features[0] : null;
  const at = feature?.geometry?.coordinates;
  const props = feature?.properties || {};
  if(!Array.isArray(at) || at.length < 2 || props.layer !== "address" || !(props.confidence >= 0.8)) return null;
  return {at:[Number(at[0]),Number(at[1])],label:String(props.name || props.label || text),place:String(props.borough || props.locality || "")};
}
async function censusAddress(text){
  const data = await getJson("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=" + encodeURIComponent(text));
  const match = data?.result?.addressMatches?.[0];
  const c = match?.coordinates;
  if(!c || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return null;
  const street = String(match.matchedAddress || text).split(",")[0];
  return {at:[c.x,c.y],label:street.replace(/\b([A-Z])([A-Z]+)\b/g,(_,a,b) => a + b.toLowerCase()),place:String(match.addressComponents?.city || "")};
}
async function lookUp(text,near){
  try{ const found = await nycAddress(text,near); if(found) return found; }catch{ /* try the next source */ }
  try{ return await censusAddress(text); }catch{ return null; }
}
async function inTurns(items,limit,work){
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({length:Math.min(limit,items.length)},async () => {
    while(next < items.length){ const i = next++; out[i] = await work(items[i]); }
  }));
  return out;
}

function points(value){
  if(!Array.isArray(value) || value.length < 2 || value.length > MAX_POINTS) return null;
  const list = value.map(p => Array.isArray(p) ? [Number(p[0]),Number(p[1])] : null);
  return list.every(p => p && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) ? list : null;
}
const coords = list => list.map(p => p[0].toFixed(6) + "," + p[1].toFixed(6)).join(";");

module.exports = async function handler(req,res){
  res.setHeader("Cache-Control","private, no-store");
  if(req.method !== "POST") return res.status(405).end();
  const authorization = req.headers.authorization || "";
  if(!/^Bearer [^\s]+$/.test(authorization)) return res.status(401).end();
  try{
    const auth = await fetch(SB + "/auth/v1/user",{headers:{apikey:KEY,authorization},redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!auth.ok) return res.status(401).end();
    const body = req.body || {};
    if(body.kind === "addresses"){
      const list = Array.isArray(body.addresses) ? body.addresses.slice(0,MAX_ADDRESSES).map(a => String(a || "").slice(0,200).trim()) : [];
      const near = Array.isArray(body.near) && body.near.length === 2 && body.near.every(Number.isFinite) ? body.near.map(Number) : null;
      const found = await inTurns(list,6,text => text ? lookUp(text,near) : null);
      return res.status(200).json({found});
    }
    // Driving times between every pair of points, in seconds (rows from, columns to).
    if(body.kind === "times"){
      const list = points(body.points);
      if(!list) return res.status(400).json({error:"points"});
      const data = await getJson(OSRM + "/table/v1/driving/" + coords(list) + "?annotations=duration");
      if(data.code !== "Ok" || !Array.isArray(data.durations)) return res.status(502).json({error:"times"});
      return res.status(200).json({times:data.durations});
    }
    // The drive through the points in order: one line per leg.
    if(body.kind === "legs"){
      const list = points(body.points);
      if(!list) return res.status(400).json({error:"points"});
      const data = await getJson(OSRM + "/route/v1/driving/" + coords(list) + "?overview=false&steps=true&geometries=geojson");
      const route = data?.routes?.[0];
      if(data.code !== "Ok" || !route) return res.status(502).json({error:"legs"});
      const legs = route.legs.map(leg => leg.steps.flatMap((step,i) => (step.geometry?.coordinates || []).slice(i ? 1 : 0)));
      return res.status(200).json({legs});
    }
    return res.status(400).json({error:"kind"});
  }catch(error){
    return res.status(502).json({error:String(error && error.message || error).slice(0,200)});
  }
};
