import { useMemo, useState } from "react";
import { money } from "../../lib/money";
import { Glass, MapIcon, Row, Section, Sheet } from "../../ui";
import { useAccount } from "../account";
import { decodePolyline, type Catalog, type Drive } from "../fares";
import { RouteMap } from "../today";
import type { Base } from "./adjust";
import { emptyDrives, farEnd, outing, type BaseDrives, type BaseEnd } from "./bases";
import { BaseRows } from "./BaseRows";

const driveTime = (minutes: number) => (minutes >= 60 ? Math.floor(minutes / 60) + " hr " + (minutes % 60 ? (minutes % 60) + " min" : "") : minutes + " min").trim();

/**
 * The quoted trip's road on a map, from Google's drive. Nothing shows until there is a road to draw. The drive
 * comes from the quote, which asks for it once: a second ask here would retry a failed one each time the card mounts.
 * A signed-in driver can set the bases they start from and end at: their drives are drawn in gray, and the figures
 * count the whole outing.
 */
export function RouteMapButton({ catalog, drive, round, bases, onBase }: {
  catalog: Catalog; drive: Drive | null | undefined; round: boolean; bases: BaseDrives; onBase: (end: BaseEnd, base: Base | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const signedIn = useAccount().status === "signedIn";
  const line = drive?.polyline ?? null;
  const { start, end } = emptyDrives(bases);
  if (!drive || !line || decodePolyline(line).length < 2) return null;
  const based = start || end;
  const totals = based ? outing(drive, round, { start, end }) : drive;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="View map" data-glass-host=""
        className="glass absolute top-3 right-3 grid size-tap place-items-center rounded-full text-tint">
        <Glass />
        <MapIcon className="size-5" />
      </button>
      {open ? (
        <Sheet open onClose={() => setOpen(false)} title="Map" closeLabel="Close">
          <OutingMap line={line} startLine={start?.polyline ?? null} endLine={end?.polyline ?? null} round={round}
            className={"w-full overflow-hidden rounded-2xl " + (signedIn ? "mb-3 h-[38dvh]" : "h-[60dvh]")} />
          {signedIn ? <BaseRows catalog={catalog} drives={bases} onBase={onBase} /> : null}
          <Section>
            <Row label="Distance" detail={totals.miles + " mi"} />
            <Row label="Drive" detail={driveTime(totals.minutes)} />
            <Row label={based ? "Tolls" : "Tolls, there and back"} detail={money(totals.tolls)} />
          </Section>
        </Sheet>
      ) : null}
    </>
  );
}

/** The trip's road and its empty drives'. Their points stay the same between renders, so the map isn't drawn again. */
function OutingMap({ line, startLine, endLine, round, className }: { line: string; startLine: string | null; endLine: string | null; round: boolean; className: string }) {
  const { points, empty, homes } = useMemo(() => {
    const points = decodePolyline(line);
    const first = points[0];
    const last = round ? first : points[points.length - 1];
    const out = startLine ? decodePolyline(startLine) : [];
    const back = endLine ? decodePolyline(endLine) : [];
    return { points, empty: [out, back].filter(road => road.length > 1), homes: [farEnd(out, first), farEnd(back, last)].filter(home => home != null) };
  }, [line, startLine, endLine, round]);
  return <RouteMap points={points} empty={empty} homes={homes} interactive className={className} />;
}
