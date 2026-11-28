"use strict";
const OWNER = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";
async function readAximote(path, options = {}){
  const response = await fetch("https://api.aximote.com/api/public/v1/" + path,{
    ...options,
    headers:{Authorization:"Bearer " + process.env.aximote_key,...options.headers},redirect:"error",signal:AbortSignal.timeout(10000)
  });
  if(!response.ok) throw new Error("Aximote returned " + response.status);
  return response;
}
function units(value,divisor){
  return Number.isFinite(value) && value >= 0 ? value / divisor : null;
}
module.exports = async function handler(req,res){
  res.setHeader("Cache-Control","private, no-store");
  if(req.method !== "GET") return res.status(405).end();
  const authorization = req.headers.authorization || "";
  if(!/^Bearer [^\s]+$/.test(authorization)) return res.status(401).end();
  try{
    const auth = await fetch(SB + "/auth/v1/user",{headers:{apikey:KEY,authorization},redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!auth.ok) return res.status(401).end();
    const user = await auth.json();
    if(user.id !== OWNER) return res.status(403).end();
    if(!process.env.aximote_key) return res.status(503).json({error:"Aximote key unavailable on this deployment."});
    const {format,tripId,since,until} = req.query || {};
    if(format != null || tripId != null){
      if(!["gpx","geojson"].includes(format) || typeof tripId !== "string" || !/^[\w.:@-]{1,200}$/.test(tripId)){
        return res.status(400).json({error:"Choose a trip and an export format."});
      }
      const file = await readAximote("trips/export/" + format,{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({tripIds:[tripId]})
      });
      const bytes = Buffer.from(await file.arrayBuffer());
      if(bytes.length > 4000000) return res.status(413).json({error:"This route export is too large to open here."});
      res.setHeader("Content-Type",format === "gpx" ? "application/gpx+xml" : "application/geo+json");
      res.setHeader("Content-Disposition",'attachment; filename="aximote-trip.' + format + '"');
      res.setHeader("X-Content-Type-Options","nosniff");
      return res.status(200).send(bytes);
    }
    const dated = since != null || until != null;
    const iso = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value);
    if(dated && (!iso(since) || !iso(until) || !(Date.parse(until) > Date.parse(since)) ||
      Date.parse(until) - Date.parse(since) > 25 * 3600000)){
      return res.status(400).json({error:"Choose one day to look up."});
    }
    const vehicles = await (await readAximote("vehicles")).json();
    const trips = [];
    for(const vehicle of vehicles){
      const query = new URLSearchParams({limit:"50",vehicleId:vehicle.id});
      if(dated){
        query.set("since",since);
        query.set("until",until);
      }
      for(let pageNumber = 0; pageNumber < (dated ? 3 : 1); pageNumber++){
        const page = await (await readAximote("trips?" + query)).json();
        for(const trip of page.items){
          const start = Date.parse(trip.startTime);
          if(!Number.isFinite(start)) throw new Error("Invalid trip date");
          if(dated && (start < Date.parse(since) || start >= Date.parse(until))) continue;
          trips.push({source_key:"api:" + vehicle.id + ":" + (trip.id ?? trip.startTime),...(dated ? {trip_id:trip.id ?? null} : {}),
            started_at:trip.startTime,ended_at:trip.endTime ?? null,distance_mi:units(trip.distanceKm,1.609344),
            duration_minutes:units(trip.durationSec,60),fuel_gallons:units(trip.fuelConsumedL,3.785411784),
            origin:typeof trip.startLocation?.locality === "string" ? trip.startLocation.locality : null,
            destination:typeof trip.endLocation?.locality === "string" ? trip.endLocation.locality : null});
        }
        if(!page.nextCursor) break;
        if(dated && pageNumber === 2) return res.status(502).json({error:"Aximote returned too many trips for this day."});
        query.set("cursor",page.nextCursor);
      }
    }
    return res.status(200).json({trips});
  }catch{
    return res.status(502).json({error:"Could not retrieve drives. Check the connection and try again."});
  }
};
