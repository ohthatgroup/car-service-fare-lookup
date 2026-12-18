import { z } from "zod";
import { supabase } from "../../lib/supabase";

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
  /** Each leg's drive, start to end. */
  legs: z.array(z.object({ minutes: z.number(), miles: z.number() })).nullable(),
  tolls: z.number().nullable(),
  /** The times count the traffic expected then. */
  traffic: z.boolean(),
});
export type Ride = z.infer<typeof Ride>;

export type RideInput = Pick<Ride, "rideDate" | "firstStopAt" | "start" | "stops" | "end" | "customer" | "fare">;

const COLUMNS = "id, ride_date, first_stop_at, start_place, stops, end_place, customer, fare, status, job_id, leave_at, legs, tolls, traffic";

type Row = {
  id: string; ride_date: string; first_stop_at: string | null; start_place: string; stops: unknown; end_place: string; customer: string | null; fare: number | null;
  status: string; job_id: string | null; leave_at?: string | null; legs?: unknown; tolls?: number | null; traffic?: boolean;
};

function fromRow(row: Row): Ride | null {
  const ride = Ride.safeParse({
    id: row.id, rideDate: row.ride_date, firstStopAt: row.first_stop_at ?? null, start: row.start_place, stops: row.stops ?? [],
    end: row.end_place, customer: row.customer ?? null, fare: row.fare == null ? null : Number(row.fare), status: row.status ?? "upcoming", jobId: row.job_id ?? null,
    leaveAt: row.leave_at ?? null, legs: row.legs ?? null, tolls: row.tolls == null ? null : Number(row.tolls), traffic: !!row.traffic,
  });
  return ride.success ? ride.data : null;
}

const toRow = (ride: RideInput) => ({
  ride_date: ride.rideDate, first_stop_at: ride.firstStopAt, start_place: ride.start, stops: ride.stops,
  end_place: ride.end, customer: ride.customer, fare: ride.fare,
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
