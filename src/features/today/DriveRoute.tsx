import { useState } from "react";
import { Sheet } from "../../ui";
import type { DriveRow } from "../ledger";
import { useRoute } from "./aximote";
import { clockLabel } from "./format";
import { tripIdOf } from "./route";
import { RouteMap } from "./RouteMap";

/** The drive's route, small; a tap opens it full size. Nothing shows where Aximote has no route for it. */
export function DriveRoute({ drive, userId, className = "mt-3" }: { drive: DriveRow; userId: string; className?: string }) {
  return tripIdOf(drive) ? <Route drive={drive} userId={userId} className={className} /> : null;
}

function Route({ drive, userId, className }: { drive: DriveRow; userId: string; className: string }) {
  const route = useRoute(drive, userId);
  const [full, setFull] = useState(false);
  if (route.isError || (route.data && route.data.length < 2)) return null;
  return (
    <>
      <button type="button" aria-label="Route" disabled={!route.data} onClick={() => setFull(true)}
        className={"block h-36 w-full overflow-hidden rounded-2xl bg-fill active:opacity-80 " + className}>
        {route.data ? <RouteMap points={route.data} className="pointer-events-none size-full" /> : null}
      </button>
      {full && route.data ? (
        <Sheet open onClose={() => setFull(false)} title={drive.started_at ? clockLabel(drive.started_at) + " drive" : "Drive"} closeLabel="Close">
          <RouteMap points={route.data} interactive className="h-[70dvh] w-full overflow-hidden rounded-2xl" />
        </Sheet>
      ) : null}
    </>
  );
}
