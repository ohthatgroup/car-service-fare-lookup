import { useMemo, useState } from "react";
import { money } from "../../lib/money";
import { Glass, MapIcon, Row, Section, Sheet } from "../../ui";
import { decodePolyline, type Drive } from "../fares";
import { RouteMap } from "../today";

const driveTime = (minutes: number) => (minutes >= 60 ? Math.floor(minutes / 60) + " hr " + (minutes % 60 ? (minutes % 60) + " min" : "") : minutes + " min").trim();

/**
 * The quoted trip's road on a map, from Google's drive. Nothing shows until there is a road to draw. The drive
 * comes from the quote, which asks for it once: a second ask here would retry a failed one each time the card mounts.
 */
export function RouteMapButton({ drive }: { drive: Drive | null | undefined }) {
  const [open, setOpen] = useState(false);
  const line = drive?.polyline ?? null;
  // The same points each render, so the map isn't drawn again.
  const points = useMemo(() => (line ? decodePolyline(line) : []), [line]);
  if (!drive || points.length < 2) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="View map" data-glass-host=""
        className="glass absolute top-3 right-3 grid size-tap place-items-center rounded-full text-tint">
        <Glass />
        <MapIcon className="size-5" />
      </button>
      {open ? (
        <Sheet open onClose={() => setOpen(false)} title="Map" closeLabel="Close">
          <RouteMap points={points} interactive className="h-[60dvh] w-full overflow-hidden rounded-2xl" />
          <Section>
            <Row label="Distance" detail={drive.miles + " mi"} />
            <Row label="Drive" detail={driveTime(drive.minutes)} />
            <Row label="Tolls, there and back" detail={money(drive.tolls)} />
          </Section>
        </Sheet>
      ) : null}
    </>
  );
}
