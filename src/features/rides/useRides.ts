import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "../account";
import { addRide, changeRide, closeRide, fetchRides, type RideInput } from "./store";

/** The driver's rides still to do, and the changes that keep the list current. */
export function useRides() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const userId = account.status === "signedIn" ? account.userId : null;
  const key = ["rides", userId] as const;
  const query = useQuery({ queryKey: key, queryFn: fetchRides, enabled: !!userId });
  const after = <T,>(work: Promise<T>) => work.finally(() => void queryClient.invalidateQueries({ queryKey: key }));
  return {
    rides: query.data ?? [],
    status: query.isError && !query.data ? "error" : query.data ? "ready" : "loading",
    add: (ride: RideInput) => after(addRide(ride)),
    change: (id: string, ride: RideInput) => after(changeRide(id, ride)),
    finish: (id: string, jobId: string) => after(closeRide(id, { status: "done", jobId })),
    remove: (id: string) => after(closeRide(id, { status: "cancelled" })),
  };
}
