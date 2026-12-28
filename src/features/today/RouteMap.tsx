import { useEffect, useRef, useState } from "react";
import type { LngLat } from "./route";

function webgl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    // The map library draws with WebGL 2 only.
    return !!canvas.getContext("webgl2");
  } catch {
    return false;
  }
}

const NONE: LngLat[][] = [];
const NO_HOMES: LngLat[] = [];

/** A drive's route on a street map. Where the map can't be drawn, the route's shape alone. */
export function RouteMap({ points, empty = NONE, homes = NO_HOMES, interactive = false, className = "" }: {
  points: LngLat[]; interactive?: boolean; className?: string;
  /** Empty drives to and from the driver's bases, in gray under the route. */ empty?: LngLat[][];
  /** The bases themselves, each marked with a house. */ homes?: LngLat[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => !webgl());
  useEffect(() => {
    const container = ref.current;
    if (failed || !container) return;
    let gone = false;
    let remove: (() => void) | undefined;
    import("./routeMapGl").then(({ drawRoute }) => {
      if (!gone) remove = drawRoute(container, points, { interactive, empty, homes, onError: () => setFailed(true) });
    }).catch(() => setFailed(true));
    return () => {
      gone = true;
      remove?.();
    };
  }, [points, empty, homes, interactive, failed]);
  return failed ? <RouteShape points={points} empty={empty} homes={homes} className={className} /> : <div ref={ref} className={"route-map " + className} />;
}

/** The route drawn on its own, scaled to fit, start and end marked. */
function RouteShape({ points, empty, homes, className }: { points: LngLat[]; empty: LngLat[][]; homes: LngLat[]; className: string }) {
  const all = [...points, ...empty.flat()];
  const lats = all.map(point => point[1]);
  const squeeze = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
  const flat = all.map(([lon, lat]) => [lon * squeeze, -lat] as const);
  const minX = Math.min(...flat.map(point => point[0]));
  const minY = Math.min(...flat.map(point => point[1]));
  const span = Math.max(Math.max(...flat.map(point => point[0])) - minX, Math.max(...flat.map(point => point[1])) - minY) || 1;
  const scale = (line: LngLat[]) => line.map(([lon, lat]) => [((lon * squeeze - minX) / span) * 100, ((-lat - minY) / span) * 100] as const);
  const path = (line: LngLat[]) => scale(line).map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2)).join(" ");
  const scaled = scale(points);
  const [startX = 0, startY = 0] = scaled[0] ?? [];
  const [endX = 0, endY = 0] = scaled[scaled.length - 1] ?? [];
  return (
    <svg viewBox="-8 -8 116 116" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Route" className={"bg-fill " + className}>
      {empty.map((line, index) => (
        <polyline key={index} points={path(line)} fill="none" stroke="var(--color-label-3)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      ))}
      <polyline points={path(points)} fill="none" stroke="var(--color-tint)" strokeWidth="2.5"
        strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={startX} cy={startY} r="2.5" fill="var(--color-green)" stroke="var(--color-surface)" strokeWidth="1" />
      <circle cx={endX} cy={endY} r="2.5" fill="var(--color-red)" stroke="var(--color-surface)" strokeWidth="1" />
      {scale(homes).map(([x, y], index) => <circle key={index} cx={x} cy={y} r="3" fill="var(--color-indigo)" stroke="var(--color-surface)" strokeWidth="1" />)}
    </svg>
  );
}
