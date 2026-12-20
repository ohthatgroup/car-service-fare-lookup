// Flight tracking for airport pickups, on free data only:
//  - adsb.lol (open data under the ODbL; the app credits it): where the plane is now, found by its call sign.
//    It only knows a plane while its transponder is on, so before takeoff the card says at the gate, taxiing or
//    not seen, and the landing time is an estimate from distance and speed.
//  - The FAA's airport status feed: flights held for an airport, ground stops and airport-wide delays.
// Pure logic, no network: index.ts fetches and saves; the unit tests cover this file.

export type Airport = { code: string; icao: string; name: string; lat: number; lon: number };

/** Airports the driver picks up at, by the words a place is written with. */
const AIRPORTS: { match: RegExp; airport: Airport }[] = [
  { match: /\bJFK\b|\bKennedy\b/i, airport: { code: "JFK", icao: "KJFK", name: "JFK", lat: 40.6413, lon: -73.7781 } },
  { match: /\bLGA\b|\bLa ?Guardia\b/i, airport: { code: "LGA", icao: "KLGA", name: "LaGuardia", lat: 40.7769, lon: -73.874 } },
  { match: /\bEWR\b|\bNewark (Liberty|Airport|International)\b/i, airport: { code: "EWR", icao: "KEWR", name: "Newark", lat: 40.6895, lon: -74.1745 } },
  { match: /\bISP\b|\bIslip\b|\bMacArthur Airport\b/i, airport: { code: "ISP", icao: "KISP", name: "Islip", lat: 40.7952, lon: -73.1002 } },
  { match: /\bTEB\b|\bTeterboro\b/i, airport: { code: "TEB", icao: "KTEB", name: "Teterboro", lat: 40.8501, lon: -74.0608 } },
  { match: /\bHPN\b|\bWestchester (County )?Airport\b/i, airport: { code: "HPN", icao: "KHPN", name: "Westchester", lat: 41.067, lon: -73.7076 } },
  { match: /\bSWF\b|\bStewart (International|Airport)\b/i, airport: { code: "SWF", icao: "KSWF", name: "Stewart", lat: 41.5041, lon: -74.1048 } },
  { match: /\bPHL\b|\bPhiladelphia (International )?Airport\b/i, airport: { code: "PHL", icao: "KPHL", name: "Philadelphia", lat: 39.8744, lon: -75.2424 } },
];

export function airportOf(place: string): Airport | null {
  return AIRPORTS.find(entry => entry.match.test(place))?.airport ?? null;
}

/** The airport the flight lands at: the first stop that is one, else the start. Its place in the ride counts from 0 at the start. */
export function rideAirport(start: string, stops: readonly string[], end: string): { airport: Airport; index: number } | null {
  const places = [start, ...stops, end];
  for (const index of [...stops.map((_, i) => i + 1), 0, places.length - 1]) {
    const airport = airportOf(places[index] ?? "");
    if (airport) return { airport, index };
  }
  return null;
}

/** Airlines' two-letter codes to the three-letter ones their planes broadcast. */
const ICAO: Record<string, string> = {
  AA: "AAL", DL: "DAL", UA: "UAL", B6: "JBU", WN: "SWA", AS: "ASA", NK: "NKS", F9: "FFT", G4: "AAY", HA: "HAL", SY: "SCX", MX: "MXY",
  "9E": "EDV", MQ: "ENY", OH: "JIA", YX: "RPA", OO: "SKW", ZW: "AWI", PT: "PDT", QX: "QXE", YV: "ASH", G7: "GJS", C5: "UCA", XP: "CXP",
  AC: "ACA", WS: "WJA", PD: "POE", BA: "BAW", VS: "VIR", AF: "AFR", KL: "KLM", LH: "DLH", LX: "SWR", OS: "AUA", SN: "BEL", EI: "EIN",
  IB: "IBE", AZ: "ITY", TP: "TAP", SK: "SAS", AY: "FIN", TK: "THY", LO: "LOT", EK: "UAE", QR: "QTR", EY: "ETD", LY: "ELY", SV: "SVA",
  MS: "MSR", RJ: "RJA", ET: "ETH", AT: "RAM", SQ: "SIA", CX: "CPA", JL: "JAL", NH: "ANA", KE: "KAL", OZ: "AAR", CI: "CAL", BR: "EVA",
  AI: "AIC", AM: "AMX", Y4: "VOI", VB: "VIV", AV: "AVA", CM: "CMP", LA: "LAN", JJ: "TAM", AR: "ARG", BW: "BWA", DE: "CFG", "4Y": "OCN",
};

/** "DL 402" as the app keeps it, from whatever was typed: "dl402", "DL 402", "DAL402". Null when it isn't a flight. */
export function normalFlight(typed: string): string | null {
  const plain = typed.toUpperCase().replace(/[\s-]+/g, "");
  const match = /^([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(plain);
  const [, airline = "", number = ""] = match ?? [];
  if (!match || !/[A-Z]/.test(airline)) return null;
  return airline + " " + number.replace(/^0+(?=\d)/, "");
}

/** The call sign the plane broadcasts: "DL 402" flies as DAL402. A three-letter code is used as typed. */
export function callSign(flight: string): string | null {
  const [airline = "", number = ""] = flight.split(" ");
  const code = airline.length === 3 ? airline : ICAO[airline];
  return code && number ? code + number : null;
}

const toRad = (deg: number) => (deg * Math.PI) / 180;
/** Great-circle distance in statute miles. */
export function miles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin(toRad(lat2 - lat1) / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Minutes to landing from here: straight-line at the plane's speed, plus the approach, which is never straight. */
export function minutesToLanding(distanceMiles: number, groundKnots: number): number {
  const mph = Math.max(groundKnots, 150) * 1.15078;
  return Math.round((distanceMiles * 1.1) / mph * 60 + (distanceMiles > 40 ? 8 : 3));
}

/** What the FAA says about an airport, as one strip: what is happening, and how much. */
export type Strip = { label: string; detail: string };

/** "1 hour and 3 minutes", "45 minutes" → minutes. */
export function durationMinutes(text: string): number | null {
  const hours = /(\d+)\s*hour/i.exec(text);
  const mins = /(\d+)\s*minute/i.exec(text);
  if (!hours && !mins) return null;
  return Number(hours?.[1] ?? 0) * 60 + Number(mins?.[1] ?? 0);
}

const tag = (block: string, name: string) => new RegExp("<" + name + "\\b[^>]*>([\\s\\S]*?)</" + name + ">", "i").exec(block)?.[1]?.trim() ?? "";
const blocks = (xml: string, name: string) => [...xml.matchAll(new RegExp("<" + name + "\\b[^>]*>[\\s\\S]*?</" + name + ">", "gi"))].map(m => m[0]);

export type Nas = {
  held: Map<string, number>;
  stopped: Set<string>;
  arrivals: Map<string, [number, number]>;
  departures: Map<string, [number, number]>;
};

/** The FAA's airport status feed (XML), read into delays by airport code. Anything it can't read is left out. */
export function parseNas(xml: string): Nas {
  const nas: Nas = { held: new Map(), stopped: new Set(), arrivals: new Map(), departures: new Map() };
  for (const block of blocks(xml, "Ground_Delay")) {
    const code = tag(block, "ARPT").toUpperCase();
    const avg = durationMinutes(tag(block, "Avg"));
    if (code && avg != null) nas.held.set(code, avg);
  }
  for (const list of blocks(xml, "Ground_Stop_List")) {
    for (const block of blocks(list, "Program")) {
      const code = tag(block, "ARPT").toUpperCase();
      if (code) nas.stopped.add(code);
    }
  }
  for (const block of blocks(xml, "Delay")) {
    const code = tag(block, "ARPT").toUpperCase();
    for (const part of blocks(block, "Arrival_Departure")) {
      const type = /Type="([^"]+)"/i.exec(part)?.[1]?.toLowerCase();
      const min = durationMinutes(tag(part, "Min"));
      const max = durationMinutes(tag(part, "Max"));
      if (!code || min == null) continue;
      (type === "departure" ? nas.departures : nas.arrivals).set(code, [min, max ?? min]);
    }
  }
  return nas;
}

const range = ([min, max]: [number, number]) => (max > min ? min + "-" + max : String(min)) + " min late";

/** The strip for flights coming into an airport: stopped, held, or arriving late. */
export function arrivalStrip(nas: Nas, airport: Airport): Strip | null {
  if (nas.stopped.has(airport.code)) return { label: "Flights to " + airport.name + " stopped", detail: "Ground stop" };
  const held = nas.held.get(airport.code);
  if (held != null) return { label: "Flights to " + airport.name + " held", detail: "~" + held + " min" };
  const late = nas.arrivals.get(airport.code);
  return late ? { label: airport.name + " arrivals", detail: range(late) } : null;
}

/** The strip for the airport the flight leaves from, once the app knows it. */
export function departureStrip(nas: Nas, origin: string): Strip | null {
  if (nas.stopped.has(origin)) return { label: origin + " departures stopped", detail: "Ground stop" };
  const late = nas.departures.get(origin);
  return late ? { label: origin + " departures", detail: range(late) } : null;
}

/** Where the flight stands, kept on the ride and drawn on its card. */
export type FlightState = {
  phase: "waiting" | "gate" | "taxi" | "air" | "landed";
  airport: string;
  airportName: string;
  origin?: string;
  miles?: number;
  totalMiles?: number;
  eta?: string;
  late?: number;
  landedAt?: string;
  seenAt?: string;
  lastMiles?: number;
  hold?: Strip | null;
  originDelay?: Strip | null;
  sent: string[];
  leaveNoticed?: string;
};

/** One look at the plane: not found, or where it is. route is "BOS-JFK" when adsb.lol knows it. */
export type Sighting = { found: false } | { found: true; ground: boolean; lat: number; lon: number; knots: number; route?: { from: string; to: string } | null };

/** The minutes after the time it was due out that a plane still not in the air counts as late. */
export const LATE_AFTER = 15;

/** The next state from the last one and a new look. */
export function nextState(prev: FlightState | null, sighting: Sighting, ctx: { airport: Airport; departsAt: number | null; now: number }): FlightState {
  const { airport, departsAt, now } = ctx;
  const base: FlightState = { phase: "waiting", airport: airport.code, airportName: airport.name, sent: prev?.sent ?? [], leaveNoticed: prev?.leaveNoticed,
    origin: prev?.origin, totalMiles: prev?.totalMiles, hold: prev?.hold, originDelay: prev?.originDelay };
  const iso = new Date(now).toISOString();
  const lateBy = (state: FlightState): FlightState => {
    const late = departsAt != null ? Math.floor((now - departsAt) / 60_000) : 0;
    return late >= LATE_AFTER ? { ...state, late } : state;
  };
  if (prev?.phase === "landed") return prev;

  if (!sighting.found) {
    // Coverage ends near the ground, so a plane lost close in, low, has landed.
    if (prev?.phase === "air" && (prev.lastMiles ?? prev.miles ?? 999) < 25) return { ...base, phase: "landed", landedAt: prev.eta && Date.parse(prev.eta) < now ? prev.eta : iso, miles: 0 };
    // Out of range over the sea or a dark patch: keep the estimate, and count it landed an hour past it.
    if (prev?.phase === "air") {
      const eta = prev.eta ? Date.parse(prev.eta) : now;
      return now > eta + 60 * 60_000 ? { ...base, phase: "landed", landedAt: prev.eta } : { ...prev };
    }
    // A plane seen at the gate or taxiing stays so for a while, as call signs drop in and out on the ground.
    if ((prev?.phase === "gate" || prev?.phase === "taxi") && prev.seenAt && now - Date.parse(prev.seenAt) < 20 * 60_000) return lateBy({ ...prev, late: undefined });
    return lateBy(base);
  }

  // A plane flying another leg first (the call sign repeats) isn't this flight yet.
  if (sighting.route && sighting.route.to !== airport.code) return lateBy(base);
  const origin = sighting.route?.from ?? prev?.origin;
  const distance = Math.round(miles(sighting.lat, sighting.lon, airport.lat, airport.lon));

  if (sighting.ground) {
    if (distance < 5) {
      // On the ground here after flying, or long after it was due out: landed. Before that, it's the plane's earlier
      // trip that ended here.
      if (prev?.phase === "air" || (departsAt != null && now > departsAt + 30 * 60_000 && !sighting.route)) return { ...base, phase: "landed", landedAt: iso, miles: 0, origin };
      return lateBy(base);
    }
    return lateBy({ ...base, phase: sighting.knots >= 4 ? "taxi" : "gate", origin, seenAt: iso });
  }

  const eta = new Date(now + minutesToLanding(distance, sighting.knots) * 60_000).toISOString();
  return { ...base, phase: "air", origin, miles: distance, lastMiles: distance, eta, seenAt: iso, totalMiles: Math.max(prev?.totalMiles ?? 0, distance) };
}

/** When to look again: every minute when the plane is close or on the ground at the start, else every two. */
export function dueForCheck(state: FlightState | null, checkedAt: number | null, now: number): boolean {
  if (state?.phase === "landed") return false;
  if (checkedAt == null) return true;
  const gap = state?.phase === "air" && (state.miles ?? 999) < 80 ? 55_000 : state?.phase === "taxi" ? 55_000 : 115_000;
  return now - checkedAt >= gap;
}

/** The window the app looks in: from half an hour before it's due out until a day after. Without a departure time, from five hours before pickup. */
export function inWindow(departsAt: number | null, firstStopAt: number | null, now: number): boolean {
  const from = departsAt != null ? departsAt - 30 * 60_000 : firstStopAt != null ? firstStopAt - 5 * 60 * 60_000 : null;
  if (from == null) return false;
  const until = (departsAt ?? firstStopAt ?? now) + 24 * 60 * 60_000;
  return now >= from && now <= until;
}

/** Minutes from landing to the curb when the driver hasn't set Landing to curb. */
export const CURB_MINUTES = 20;

/**
 * The leave time for a pickup at the airport: the planned one, or later when the plane lands later than planned.
 * Never earlier, since the pickup time was set with the customer.
 */
export function flightLeave(state: FlightState, ride: { firstStopAt: number; firstLegMinutes: number; bufferMinutes: number; curbMinutes?: number }): number | null {
  if (state.phase !== "air" || !state.eta) return null;
  const planned = ride.firstStopAt - (ride.firstLegMinutes + ride.bufferMinutes) * 60_000;
  const wanted = Date.parse(state.eta) + (ride.curbMinutes ?? CURB_MINUTES) * 60_000 - (ride.firstLegMinutes + ride.bufferMinutes) * 60_000;
  return Math.max(planned, wanted);
}

export type Notice = { key: string; title: string; body: string };

/** The notifications a change of state brings, each once (late, took off, landed), plus a moved leave time. */
export function notices(flight: string, prev: FlightState | null, next: FlightState, leave: number | null, departsAt: number | null, clock: (ms: number) => string): { notices: Notice[]; state: FlightState } {
  const out: Notice[] = [];
  const sent = new Set(next.sent);
  const once = (key: string, title: string, body: string) => { if (!sent.has(key)) { sent.add(key); out.push({ key, title, body }); } };
  if (next.late != null && next.phase !== "air" && next.phase !== "landed") {
    once("late", flight + " hasn't taken off", (departsAt != null ? "Due out " + clock(departsAt) + " · " : "") + next.late + " min late");
  }
  let leaveNoticed = next.leaveNoticed;
  if (next.phase === "air" && next.eta) {
    const lands = "Lands ~" + clock(Date.parse(next.eta));
    if (!sent.has("air")) {
      once("air", flight + " took off", lands + (leave != null ? " · Leave " + clock(leave) : ""));
      leaveNoticed = leave != null ? new Date(leave).toISOString() : undefined;
    } else if (leave != null && leaveNoticed && Math.abs(leave - Date.parse(leaveNoticed)) >= 10 * 60_000) {
      out.push({ key: "leave", title: flight + " now lands ~" + clock(Date.parse(next.eta)), body: "Leave " + clock(leave) });
      leaveNoticed = new Date(leave).toISOString();
    }
  }
  if (next.phase === "landed" && prev?.phase !== "landed") once("landed", flight + " landed", next.airportName);
  return { notices: out, state: { ...next, sent: [...sent], leaveNoticed } };
}
