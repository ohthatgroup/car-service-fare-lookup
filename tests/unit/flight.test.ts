import { describe, expect, it } from "vitest";
import {
  airportOf, arrivalStrip, callSign, departureStrip, dueForCheck, flightLeave, inWindow, nextState, normalFlight, notices, parseNas, rideAirport,
  type FlightState,
} from "../../supabase/functions/ride-alerts/flight";

const airport = (place: string) => {
  const found = airportOf(place);
  if (!found) throw new Error("no airport in " + place);
  return found;
};
const LGA = airport("LaGuardia Airport, Terminal B");
const at = (iso: string) => Date.parse(iso);
const clock = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(ms));

describe("flight numbers", () => {
  it("are kept as code, space, number, from however they were typed", () => {
    expect(normalFlight("dl402")).toBe("DL 402");
    expect(normalFlight(" B6 0088 ")).toBe("B6 88");
    expect(normalFlight("RPA4321")).toBe("RPA 4321");
    expect(normalFlight("4021")).toBeNull();
    expect(normalFlight("LaGuardia")).toBeNull();
  });
  it("fly under the airline's three-letter call sign", () => {
    expect(callSign("DL 402")).toBe("DAL402");
    expect(callSign("B6 88")).toBe("JBU88");
    expect(callSign("RPA 4321")).toBe("RPA4321");
    expect(callSign("ZZ 1")).toBeNull();
  });
});

describe("the airport", () => {
  it("is found in the places by name or code, the first stop before the start", () => {
    expect(rideAirport("Starting point not set", ["LaGuardia Airport, Terminal B"], "Crown Heights, Brooklyn, NY")).toMatchObject({ airport: { code: "LGA" }, index: 1 });
    expect(rideAirport("JFK Terminal 4", [], "Williamsburg")).toMatchObject({ airport: { code: "JFK" }, index: 0 });
    expect(rideAirport("Home", ["1520 49th St"], "Newark Ave, Jersey City")).toBeNull();
    expect(airportOf("Newark Liberty International Airport")?.code).toBe("EWR");
  });
});

const NAS = `<AIRPORT_STATUS_INFORMATION><Update_Time>Sun Dec 20 06:14:33 2026 GMT</Update_Time>
<Delay_type><Name>Ground Delay Programs</Name><Ground_Delay_List><Ground_Delay><ARPT>LGA</ARPT><Reason>low ceilings</Reason><Avg>45 minutes</Avg><Max>1 hour and 31 minutes</Max></Ground_Delay></Ground_Delay_List></Delay_type>
<Delay_type><Name>Ground Stops</Name><Ground_Stop_List><Program><ARPT>BOS</ARPT><Reason>thunderstorms</Reason><End_Time>8:15 pm EST</End_Time></Program></Ground_Stop_List></Delay_type>
<Delay_type><Name>General Arrival/Departure Delay Info</Name><Arrival_Departure_Delay_List><Delay><ARPT>ATL</ARPT><Reason>VOL:Volume</Reason><Arrival_Departure Type="Departure"><Min>31 minutes</Min><Max>45 minutes</Max><Trend>Increasing</Trend></Arrival_Departure></Delay>
<Delay><ARPT>JFK</ARPT><Reason>WX</Reason><Arrival_Departure Type="Arrival"><Min>16 minutes</Min><Max>30 minutes</Max><Trend>Steady</Trend></Arrival_Departure></Delay></Arrival_Departure_Delay_List></Delay_type>
</AIRPORT_STATUS_INFORMATION>`;

describe("the FAA's airport status", () => {
  const nas = parseNas(NAS);
  it("gives flights held for an airport, stops, and late arrivals and departures", () => {
    expect(arrivalStrip(nas, LGA)).toEqual({ label: "Flights to LaGuardia held", detail: "~45 min" });
    expect(arrivalStrip(nas, airport("JFK"))).toEqual({ label: "JFK arrivals", detail: "16-30 min late" });
    expect(arrivalStrip(nas, airport("EWR"))).toBeNull();
    expect(departureStrip(nas, "ATL")).toEqual({ label: "ATL departures", detail: "31-45 min late" });
    expect(departureStrip(nas, "BOS")).toEqual({ label: "BOS departures stopped", detail: "Ground stop" });
  });
  it("reads nothing from a feed it doesn't know", () => {
    expect(arrivalStrip(parseNas("<html>down</html>"), LGA)).toBeNull();
  });
});

describe("where the flight stands", () => {
  const departsAt = at("2026-12-20T03:30:00Z"); // 10:30 PM New York
  const ctx = (now: string) => ({ airport: LGA, departsAt, now: at(now) });
  it("is at the gate, then taxiing, with where it leaves from", () => {
    const gate = nextState(null, { found: true, ground: true, lat: 33.64, lon: -84.43, knots: 0, route: { from: "ATL", to: "LGA" } }, ctx("2026-12-20T03:20:00Z"));
    expect(gate).toMatchObject({ phase: "gate", origin: "ATL" });
    expect(gate.late).toBeUndefined();
    const taxi = nextState(gate, { found: true, ground: true, lat: 33.64, lon: -84.42, knots: 12 }, ctx("2026-12-20T03:52:00Z"));
    expect(taxi).toMatchObject({ phase: "taxi", origin: "ATL", late: 22 });
  });
  it("is late when it isn't seen after it was due out", () => {
    expect(nextState(null, { found: false }, ctx("2026-12-20T03:40:00Z")).late).toBeUndefined();
    expect(nextState(null, { found: false }, ctx("2026-12-20T03:55:00Z"))).toMatchObject({ phase: "waiting", late: 25 });
  });
  it("leaves out the plane's earlier trip under the same call sign", () => {
    expect(nextState(null, { found: true, ground: false, lat: 30, lon: -90, knots: 400, route: { from: "MSY", to: "ATL" } }, ctx("2026-12-20T02:00:00Z")).phase).toBe("waiting");
  });
  it("flies with a landing estimate, then lands when lost close in or seen on the ground here", () => {
    const air = nextState(null, { found: true, ground: false, lat: 39.9, lon: -75.2, knots: 300 }, ctx("2026-12-20T05:00:00Z"));
    expect(air.phase).toBe("air");
    expect(air.miles).toBeGreaterThan(70);
    expect(Date.parse(air.eta ?? "")).toBeGreaterThan(at("2026-12-20T05:15:00Z"));
    const close = nextState(air, { found: true, ground: false, lat: 40.7, lon: -73.95, knots: 160 }, ctx("2026-12-20T05:25:00Z"));
    expect(close.miles).toBeLessThan(10);
    expect(nextState(close, { found: false }, ctx("2026-12-20T05:30:00Z")).phase).toBe("landed");
    expect(nextState(close, { found: true, ground: true, lat: 40.777, lon: -73.873, knots: 20 }, ctx("2026-12-20T05:30:00Z")).phase).toBe("landed");
  });
});

describe("the leave time and notifications", () => {
  const air: FlightState = { phase: "air", airport: "LGA", airportName: "LaGuardia", eta: "2026-12-20T05:40:00Z", miles: 120, sent: [] };
  it("moves later when the plane lands late, never earlier", () => {
    const ride = { firstStopAt: at("2026-12-20T05:45:00Z"), firstLegMinutes: 30, bufferMinutes: 10 };
    expect(new Date(flightLeave(air, ride) ?? 0).toISOString()).toBe("2026-12-20T05:20:00.000Z");
    expect(new Date(flightLeave({ ...air, eta: "2026-12-20T05:00:00Z" }, ride) ?? 0).toISOString()).toBe("2026-12-20T05:05:00.000Z");
  });
  it("uses the driver's Landing to curb minutes", () => {
    const ride = { firstStopAt: at("2026-12-20T05:45:00Z"), firstLegMinutes: 30, bufferMinutes: 10, curbMinutes: 35 };
    expect(new Date(flightLeave(air, ride) ?? 0).toISOString()).toBe("2026-12-20T05:35:00.000Z");
  });
  it("tells each change once", () => {
    const late = notices("DL 402", null, { phase: "waiting", airport: "LGA", airportName: "LaGuardia", late: 20, sent: [] }, null, at("2026-12-20T03:30:00Z"), clock);
    expect(late.notices).toEqual([{ key: "late", title: "DL 402 hasn't taken off", body: "Due out 10:30 PM · 20 min late" }]);
    expect(notices("DL 402", late.state, { ...late.state, late: 25 }, null, null, clock).notices).toEqual([]);
    const up = notices("DL 402", late.state, { ...air, sent: late.state.sent }, at("2026-12-20T05:20:00Z"), null, clock);
    expect(up.notices).toEqual([{ key: "air", title: "DL 402 took off", body: "Lands ~12:40 AM · Leave 12:20 AM" }]);
    const moved = notices("DL 402", up.state, { ...up.state, eta: "2026-12-20T06:00:00Z" }, at("2026-12-20T05:40:00Z"), null, clock);
    expect(moved.notices).toEqual([{ key: "leave", title: "DL 402 now lands ~1:00 AM", body: "Leave 12:40 AM" }]);
    const down = notices("DL 402", moved.state, { ...moved.state, phase: "landed" }, null, null, clock);
    expect(down.notices).toEqual([{ key: "landed", title: "DL 402 landed", body: "LaGuardia" }]);
  });
});

describe("when the app looks", () => {
  it("starts half an hour before it's due out, and looks every minute or two", () => {
    expect(inWindow(at("2026-12-20T03:30:00Z"), null, at("2026-12-20T02:55:00Z"))).toBe(false);
    expect(inWindow(at("2026-12-20T03:30:00Z"), null, at("2026-12-20T03:05:00Z"))).toBe(true);
    expect(inWindow(null, null, at("2026-12-20T03:05:00Z"))).toBe(false);
    expect(dueForCheck(null, at("2026-12-20T03:05:00Z"), at("2026-12-20T03:06:00Z"))).toBe(false);
    expect(dueForCheck(null, at("2026-12-20T03:05:00Z"), at("2026-12-20T03:07:00Z"))).toBe(true);
    expect(dueForCheck({ phase: "landed", airport: "LGA", airportName: "LaGuardia", sent: [] }, null, 0)).toBe(false);
  });
});
