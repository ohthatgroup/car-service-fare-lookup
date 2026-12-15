"use strict";
/* A ride's drive, for the signed-in driver who owns it: when to leave to reach the first stop on time, each leg's
   minutes and miles, and the tolls. With a Google Maps key (GOOGLE_MAPS_KEY) the times count the traffic expected at
   that hour and the tolls are Google's (E-ZPass NY); without one, addresses come from NYC GeoSearch and the Census,
   and times from OSRM over OpenStreetMap, with no traffic and no tolls. The answer is saved on the ride. */
const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";
const OSRM = "https://router.project-osrm.org";
const AGENT = "FareLookup rides (farelookup.vercel.app)";
const ROUTES = "https://routes.googleapis.com/directions/v2:computeRoutes";
const METERS_PER_MILE = 1609.344;

async function getJson(url,init){
  const response = await fetch(url,{...init,headers:{"User-Agent":AGENT,Accept:"application/json",...(init && init.headers)},redirect:"follow",signal:AbortSignal.timeout(9000)});
  if(!response.ok) throw new Error(new URL(url).host + " returned " + response.status);
  return response.json();
}

/* ---------- Google Routes ---------- */
const seconds = value => (typeof value === "string" && /^\d+(\.\d+)?s$/.test(value) ? parseFloat(value) : null);
const money = price => (price ? Number(price.units || 0) + Number(price.nanos || 0) / 1e9 : 0);

async function google(key,places,departure,{tolls}){
  const at = place => ({address:place});
  const body = {
    origin:at(places[0]),destination:at(places[places.length - 1]),intermediates:places.slice(1,-1).map(at),
    travelMode:"DRIVE",routingPreference:"TRAFFIC_AWARE_OPTIMAL",units:"IMPERIAL",
  };
  // Google only takes a time from now on; a past one means now.
  if(departure && departure.getTime() > Date.now() + 60000) body.departureTime = departure.toISOString();
  if(tolls){ body.extraComputations = ["TOLLS"]; body.routeModifiers = {tollPasses:["US_NY_EZPASSNY","US_NJ_EZPASSNJ"]}; }
  const mask = "routes.legs.duration,routes.legs.distanceMeters" + (tolls ? ",routes.travelAdvisory.tollInfo" : "");
  const data = await getJson(ROUTES,{method:"POST",headers:{"Content-Type":"application/json","X-Goog-Api-Key":key,"X-Goog-FieldMask":mask},body:JSON.stringify(body)});
  const route = data && Array.isArray(data.routes) ? data.routes[0] : null;
  if(!route || !Array.isArray(route.legs)) throw new Error("no route");
  const legs = route.legs.map(leg => ({minutes:Math.round((seconds(leg.duration) || 0) / 60),miles:Math.round((leg.distanceMeters || 0) / METERS_PER_MILE * 10) / 10}));
  const info = route.travelAdvisory && route.travelAdvisory.tollInfo;
  const toll = tolls ? (info && Array.isArray(info.estimatedPrice) ? Math.round(info.estimatedPrice.reduce((sum,price) => sum + money(price),0) * 100) / 100 : 0) : null;
  return {legs,tolls:toll};
}

/** Leave time for a first stop reached by `arrive`: the first leg's time with the traffic of the hour, asked twice so the hour is right. */
async function googleTiming(key,places,arrive){
  let leave = null;
  if(arrive){
    let guess = new Date(arrive.getTime() - 30 * 60000);
    for(let pass = 0; pass < 2; pass++){
      const first = await google(key,places.slice(0,2),guess,{tolls:false});
      leave = new Date(arrive.getTime() - first.legs[0].minutes * 60000);
      if(Math.abs(leave.getTime() - guess.getTime()) < 5 * 60000) break;
      guess = leave;
    }
  }
  const whole = await google(key,places,leave || null,{tolls:true});
  return {legs:whole.legs,tolls:whole.tolls,leave,traffic:true};
}

/* ---------- Free fallback: NYC GeoSearch / Census + OSRM ---------- */
async function nycAddress(text){
  const data = await getJson("https://geosearch.planninglabs.nyc/v2/search?size=1&text=" + encodeURIComponent(text));
  const feature = Array.isArray(data && data.features) ? data.features[0] : null;
  const at = feature && feature.geometry && feature.geometry.coordinates;
  const props = (feature && feature.properties) || {};
  if(!Array.isArray(at) || props.layer !== "address" || !(props.confidence >= 0.8)) return null;
  return [Number(at[0]),Number(at[1])];
}
async function censusAddress(text){
  const data = await getJson("https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=" + encodeURIComponent(text));
  const c = data && data.result && data.result.addressMatches && data.result.addressMatches[0] && data.result.addressMatches[0].coordinates;
  return c && Number.isFinite(c.x) && Number.isFinite(c.y) ? [c.x,c.y] : null;
}
async function place(text){
  try{ const found = await nycAddress(text); if(found) return found; }catch{ /* the next source */ }
  try{ return await censusAddress(text); }catch{ return null; }
}
async function freeTiming(places,arrive){
  const points = await Promise.all(places.map(place));
  const missing = points.findIndex(point => !point);
  if(missing >= 0) return {notFound:places[missing]};
  const data = await getJson(OSRM + "/route/v1/driving/" + points.map(p => p[0].toFixed(6) + "," + p[1].toFixed(6)).join(";") + "?overview=false");
  const route = data && data.routes && data.routes[0];
  if(data.code !== "Ok" || !route) throw new Error("no route");
  const legs = route.legs.map(leg => ({minutes:Math.round(leg.duration / 60),miles:Math.round(leg.distance / METERS_PER_MILE * 10) / 10}));
  return {legs,tolls:null,leave:arrive ? new Date(arrive.getTime() - legs[0].minutes * 60000) : null,traffic:false};
}

module.exports = async function handler(req,res){
  res.setHeader("Cache-Control","private, no-store");
  if(req.method !== "POST") return res.status(405).end();
  const authorization = req.headers.authorization || "";
  if(!/^Bearer [^\s]+$/.test(authorization)) return res.status(401).end();
  const id = String((req.body || {}).ride || "");
  if(!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({error:"ride"});
  try{
    const headers = {apikey:KEY,authorization,"Content-Type":"application/json"};
    // Row-level security lets the driver read and change only their own ride.
    const rows = await getJson(SB + "/rest/v1/fl2_rides?select=start_place,stops,end_place,first_stop_at&id=eq." + id,{headers});
    const ride = Array.isArray(rows) ? rows[0] : null;
    if(!ride) return res.status(404).end();
    const stops = Array.isArray(ride.stops) ? ride.stops.map(String) : [];
    const places = [ride.start_place,...stops,ride.end_place].map(text => String(text).slice(0,200));
    const arrive = ride.first_stop_at ? new Date(ride.first_stop_at) : null;
    const key = process.env.GOOGLE_MAPS_KEY;
    let timing;
    if(key){
      try{ timing = await googleTiming(key,places,arrive); }catch{ timing = null; }
    }
    if(!timing) timing = await freeTiming(places,arrive);
    if(timing.notFound) return res.status(200).json({notFound:timing.notFound});
    // A new leave time gets its own head-out alert.
    const saved = {leave_at:timing.leave ? timing.leave.toISOString() : null,legs:timing.legs,tolls:timing.tolls,traffic:timing.traffic,timed_at:new Date().toISOString(),alerted_at:null};
    const patch = await fetch(SB + "/rest/v1/fl2_rides?id=eq." + id,{method:"PATCH",headers,body:JSON.stringify(saved),signal:AbortSignal.timeout(8000)});
    if(!patch.ok) return res.status(502).json({error:"save"});
    return res.status(200).json(saved);
  }catch(error){
    return res.status(502).json({error:String(error && error.message || error).slice(0,200)});
  }
};
