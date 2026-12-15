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
});
export type Ride = z.infer<typeof Ride>;

export type RideInput = Pick<Ride, "rideDate" | "firstStopAt" | "start" | "stops" | "end" | "customer" | "fare">;

const COLUMNS = "id, ride_date, first_stop_at, start_place, stops, end_place, customer, fare, status, job_id";

type Row = { id: string; ride_date: string; first_stop_at: string | null; start_place: string; stops: unknown; end_place: string; customer: string | null; fare: number | null; status: string; job_id: string | null };

function fromRow(row: Row): Ride | null {
  const ride = Ride.safeParse({
    id: row.id, rideDate: row.ride_date, firstStopAt: row.first_stop_at ?? null, start: row.start_place, stops: row.stops ?? [],
    end: row.end_place, customer: row.customer ?? null, fare: row.fare == null ? null : Number(row.fare), status: row.status ?? "upcoming", jobId: row.job_id ?? null,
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

export async function addRide(ride: RideInput): Promise<void> {
  const id = crypto.randomUUID();
  const { error } = await supabase.from("fl2_rides").insert({ ...toRow(ride), source: "manual", source_key: id });
  if (error) throw new Error(error.message);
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
