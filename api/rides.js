"use strict";
/* Rides sent in from outside the app, such as the driver's ChatGPT reading their messages.
   POST with "Authorization: Bearer <the key from Settings > Routes > ChatGPT>" and a ride (or {"rides":[...]}):
   { "date": "2026-12-16", "firstStop": "14:55", "start": "...", "stops": ["..."], "end": "...",
     "customer": "...", "fare": 225, "key": "a name for this ride, so sending it twice adds it once" }
   GET answers the OpenAPI description a ChatGPT action is set up from. */
const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";

const RIDE = {
  type: "object",
  required: ["date", "start", "end"],
  properties: {
    date: { type: "string", description: "The ride's day, YYYY-MM-DD, New York time." },
    firstStop: { type: "string", description: "When to reach the first stop, HH:MM in 24-hour New York time." },
    start: { type: "string", description: "Where the driver leaves from: a full street address." },
    stops: { type: "array", items: { type: "string" }, description: "Each stop's full street address, in order." },
    end: { type: "string", description: "Where the ride ends: a full street address. On a return trip, the return." },
    customer: { type: "string", description: "Who the ride is for." },
    fare: { type: "number", description: "The agreed fare in dollars." },
    key: { type: "string", description: "A name unique to this ride, such as the message's date and sender, so it is added once." },
  },
};

function openapi(host){
  return {
    openapi: "3.1.0",
    info: { title: "FareLookup rides", version: "1.0.0", description: "Adds upcoming rides to the driver's Routes in FareLookup." },
    servers: [{ url: "https://" + host }],
    paths: { "/api/rides": { post: {
      operationId: "addRides",
      summary: "Add one or more upcoming rides",
      requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["rides"], properties: { rides: { type: "array", items: RIDE } } } } } },
      responses: { "200": { description: "How many were added; a ride already added is not added again." } },
    } } },
    components: { securitySchemes: { key: { type: "http", scheme: "bearer" } } },
    security: [{ key: [] }],
  };
}

module.exports = async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method === "GET") return res.status(200).json(openapi(req.headers.host || "farelookup.vercel.app"));
  if(req.method !== "POST") return res.status(405).end();
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(req.headers.authorization || "");
  if(!match) return res.status(401).json({error:"key"});
  const body = req.body || {};
  const rides = (Array.isArray(body.rides) ? body.rides : [body]).slice(0,20);
  let added = 0;
  const problems = [];
  for(const ride of rides){
    const response = await fetch(SB + "/rest/v1/rpc/fl2_add_ride_by_key",{
      method:"POST",
      headers:{apikey:KEY,authorization:"Bearer " + KEY,"Content-Type":"application/json"},
      body:JSON.stringify({p_key:match[1],p_ride:ride}),
      signal:AbortSignal.timeout(8000),
    });
    if(response.status === 401 || response.status === 403) return res.status(401).json({error:"key"});
    if(!response.ok){ problems.push(String((await response.json().catch(() => ({}))).message || response.status).slice(0,120)); continue; }
    if(await response.json()) added++;
  }
  return res.status(problems.length && !added ? 400 : 200).json({added,problems});
};
