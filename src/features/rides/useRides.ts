import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "../account";
import { addRide, changeRide, closeRide, fetchRides, setRideAlert, timeRide, type Ride, type RideInput } from "./store";

/** The driver's rides still to do, and the changes that keep the list current. */
export function useRides() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const userId = account.status === "signedIn" ? account.userId : null;
  const key = ["rides", userId] as const;
  const query = useQuery({ queryKey: key, queryFn: fetchRides, enabled: !!userId });
  const after = <T,>(work: Promise<T>) => work.finally(() => void queryClient.invalidateQueries({ queryKey: key }));
  const retime = (id: string) => timeRide(id).then(() => queryClient.invalidateQueries({ queryKey: key }), () => undefined);
  return {
    rides: query.data ?? [],
    status: query.isError && !query.data ? "error" : query.data ? "ready" : "loading",
    // A saved ride shows at once; its leave time and drive follow when they're worked out.
    add: (ride: RideInput) => after(addRide(ride).then(id => void retime(id))),
    change: (id: string, ride: RideInput) => after(changeRide(id, ride).then(() => void retime(id))),
    finish: (id: string, jobId: string) => after(closeRide(id, { status: "done", jobId })),
    remove: (id: string) => after(closeRide(id, { status: "cancelled" })),
    setAlert: (ride: Ride, minutes: number) => after(setRideAlert(ride, minutes)),
    /** Check traffic: Google's leave time and tolls for this ride, on a press. Throws with what went wrong. */
    checkTraffic: (id: string) => after(timeRide(id, true)),
  };
}
