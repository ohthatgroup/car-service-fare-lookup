import { z } from "zod";
import { supabase } from "../../lib/supabase";

const Strip = z.object({ label: z.string(), detail: z.string() }).nullable().optional().catch(null);
/** Where the flight stands, as the ride-alerts function keeps it; anything unreadable counts as not yet seen. */
const Flight = z.object({
  phase: z.enum(["waiting", "gate", "taxi", "air", "landed"]),
  airport: z.string(),
  airportName: z.string(),
  origin: z.string().optional().catch(undefined),
  miles: z.number().optional().catch(undefined),
  totalMiles: z.number().optional().catch(undefined),
  eta: z.string().optional().catch(undefined),
  late: z.number().optional().catch(undefined),
  landedAt: z.string().optional().catch(undefined),
  hold: Strip,
  originDelay: Strip,
}).nullable().catch(null);
export type FlightNow = NonNullable<z.infer<typeof Flight>>;

/** A ride planned ahead: from the start, through the stops in order, to the end. */
export const Ride = z.object({
  id: z.string(),
  rideDate: z.string(),
  firstStopAt: z.string().nullable(),
  start: z.string(),
  stops: z.array(z.string()),
  end: z.string(),
  customer: z.string().nullable(),
  fare: z.number().nullable(),
  status: z.enum(["upcoming", "done", "cancelled"]),
  jobId: z.string().nullable(),
  /** When to leave to reach the first stop on time, worked out from the places. */
  leaveAt: z.string().nullable(),
  /** The leave time is rough: it goes by the middle of a town. */
  leaveAbout: z.boolean(),
  /** The base the leave time counts from, when the ride came in without a start. */
  leaveFrom: z.string().nullable(),
  /** The places were looked up, so a ride still without a leave time will get no head-out alert. */
  timed: z.boolean(),
  /** Each leg's drive, start to end; null until every place is found. */
  legs: z.array(z.object({ minutes: z.number(), miles: z.number() })).nullable(),
  tolls: z.number().nullable(),
  /** The times count the traffic expected then. */
  traffic: z.boolean(),
  /** The flight to meet: "DL 402". */
  flight: z.string().nullable(),
  /** When the flight is due out. */
  flightDepartsAt: z.string().nullable(),
  flightNow: Flight,
  /** This ride's own head-out alert, in minutes before leaving; -1 for none, null as Settings has it. */
  alertMinutes: z.number().nullable(),
});
export type Ride = z.infer<typeof Ride>;

export type RideInput = Pick<Ride, "rideDate" | "firstStopAt" | "start" | "stops" | "end" | "customer" | "fare" | "flight" | "flightDepartsAt">;

const COLUMNS = "id, ride_date, first_stop_at, start_place, stops, end_place, customer, fare, status, job_id, leave_at, legs, tolls, traffic, flight, flight_departs_at, flight_state, timed_at, alert_minutes";

type Row = {
  id: string; ride_date: string; first_stop_at: string | null; start_place: string; stops: unknown; end_place: string; customer: string | null; fare: number | null;
  status: string; job_id: string | null; leave_at?: string | null; legs?: unknown; tolls?: number | null; traffic?: boolean;
  flight?: string | null; flight_departs_at?: string | null; flight_state?: unknown; timed_at?: string | null; alert_minutes?: number | null;
};

/** What the ride-alerts function says on the first leg: whether the leave time is rough, and the base it's from. */
const FirstLeg = z.object({ about: z.boolean().optional().catch(undefined), from: z.string().optional().catch(undefined) }).catch({});

function fromRow(row: Row): Ride | null {
  const legs = Array.isArray(row.legs) ? row.legs as unknown[] : [];
  const first = FirstLeg.parse(legs[0]);
  const places = Array.isArray(row.stops) ? row.stops.length + 1 : 1;
  const ride = Ride.safeParse({
    id: row.id, rideDate: row.ride_date, firstStopAt: row.first_stop_at ?? null, start: row.start_place, stops: row.stops ?? [],
    end: row.end_place, customer: row.customer ?? null, fare: row.fare == null ? null : Number(row.fare), status: row.status ?? "upcoming", jobId: row.job_id ?? null,
    leaveAt: row.leave_at ?? null, leaveAbout: !!first.about, leaveFrom: first.from ?? null, timed: !!row.timed_at, legs: legs.length === places ? legs : null, tolls: row.tolls == null ? null : Number(row.tolls), traffic: !!row.traffic,
    flight: row.flight ?? null, flightDepartsAt: row.flight_departs_at ?? null, flightNow: row.flight_state ?? null, alertMinutes: row.alert_minutes ?? null,
  });
  return ride.success ? ride.data : null;
}

const toRow = (ride: RideInput) => ({
  ride_date: ride.rideDate, first_stop_at: ride.firstStopAt, start_place: ride.start, stops: ride.stops,
  end_place: ride.end, customer: ride.customer, fare: ride.fare, flight: ride.flight, flight_departs_at: ride.flightDepartsAt,
});

/** Rides still to do, soonest first. A ride whose row can't be read is left out rather than breaking the screen. */
export async function fetchRides(): Promise<Ride[]> {
  const { data, error } = await supabase.from("fl2_rides").select(COLUMNS).eq("status", "upcoming")
    .order("ride_date", { ascending: true }).order("first_stop_at", { ascending: true, nullsFirst: false });
  if (error) throw new Error(error.message);
  return (data as Row[]).flatMap(row => fromRow(row) ?? []);
}

/** The planned ride a job was made from, if any. */
export async function fetchJobRide(jobId: string): Promise<Ride | null> {
  const { data, error } = await supabase.from("fl2_rides").select(COLUMNS).eq("job_id", jobId).limit(1);
  if (error) throw new Error(error.message);
  return (data as Row[]).map(fromRow).find(Boolean) ?? null;
}

/** Saves a new ride and returns its id. */
export async function addRide(ride: RideInput): Promise<string> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from("fl2_rides").insert({ id, ...toRow(ride), source: "manual", source_key: id });
  if (error) throw new Error(error.message);
  return id;
}

/**
 * Works out the ride's leave time, legs and tolls from its places, and saves them on the ride: on free maps, or on
 * Google with the traffic of that hour when the driver pressed Check traffic (on their own Google key).
 */
export async function timeRide(id: string, traffic = false): Promise<void> {
  const { error } = await supabase.functions.invoke("ride-alerts", { body: { kind: "time", ride: id, ...(traffic ? { traffic: true } : {}) } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new Error(status === 404 ? "Not found" : status === 403 ? "No Google key" : "Didn’t work");
  }
}

export async function changeRide(id: string, ride: RideInput): Promise<void> {
  const { error } = await supabase.from("fl2_rides").update(toRow(ride)).eq("id", id);
  if (error) throw new Error(error.message);
}

/** A finished ride keeps the job it became; a removed one is marked cancelled, so nothing is lost. */
export async function closeRide(id: string, close: { status: "done"; jobId: string } | { status: "cancelled" }): Promise<void> {
  const { error } = await supabase.from("fl2_rides").update(close.status === "done" ? { status: "done", job_id: close.jobId } : { status: "cancelled" }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Gives a ride its own head-out alert, or none. One still to come is sent even when an earlier one already went out. */
export async function setRideAlert(ride: Pick<Ride, "id" | "leaveAt">, minutes: number): Promise<void> {
  const ahead = minutes >= 0 && ride.leaveAt != null && Date.parse(ride.leaveAt) - minutes * 60_000 > Date.now();
  const { error } = await supabase.from("fl2_rides").update({ alert_minutes: minutes, ...(ahead ? { alerted_at: null } : {}) }).eq("id", ride.id);
  if (error) throw new Error("Couldn’t save the alert.");
}

/** Moves the leave times of rides still to head out for by this many minutes, when Settings > Alerts > Arrive changes. */
export async function moveLeaveTimes(minutes: number): Promise<void> {
  const { data, error } = await supabase.from("fl2_rides").select("id, leave_at").eq("status", "upcoming").is("alerted_at", null).gt("leave_at", new Date().toISOString());
  if (error) throw new Error("Couldn’t move the rides already planned.");
  for (const ride of data) {
    if (!ride.leave_at) continue;
    const { error: failed } = await supabase.from("fl2_rides").update({ leave_at: new Date(Date.parse(ride.leave_at) + minutes * 60_000).toISOString() }).eq("id", ride.id);
    if (failed) throw new Error("Couldn’t move the rides already planned.");
  }
}
