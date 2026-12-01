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

/** A drive's route on a street map. Where the map can't be drawn, the route's shape alone. */
export function RouteMap({ points, interactive = false, className = "" }: { points: LngLat[]; interactive?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => !webgl());
  useEffect(() => {
    const container = ref.current;
    if (failed || !container) return;
    let gone = false;
    let remove: (() => void) | undefined;
    import("./routeMapGl").then(({ drawRoute }) => {
      if (!gone) remove = drawRoute(container, points, { interactive, onError: () => setFailed(true) });
    }).catch(() => setFailed(true));
    return () => {
      gone = true;
      remove?.();
    };
  }, [points, interactive, failed]);
  return failed ? <RouteShape points={points} className={className} /> : <div ref={ref} className={"route-map " + className} />;
}

/** The route drawn on its own, scaled to fit, start and end marked. */
function RouteShape({ points, className }: { points: LngLat[]; className: string }) {
  const lats = points.map(point => point[1]);
  const squeeze = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
  const flat = points.map(([lon, lat]) => [lon * squeeze, -lat] as const);
  const minX = Math.min(...flat.map(point => point[0]));
  const minY = Math.min(...flat.map(point => point[1]));
  const span = Math.max(Math.max(...flat.map(point => point[0])) - minX, Math.max(...flat.map(point => point[1])) - minY) || 1;
  const scaled = flat.map(([x, y]) => [((x - minX) / span) * 100, ((y - minY) / span) * 100] as const);
  const [startX = 0, startY = 0] = scaled[0] ?? [];
  const [endX = 0, endY = 0] = scaled[scaled.length - 1] ?? [];
  return (
    <svg viewBox="-8 -8 116 116" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Route" className={"bg-fill " + className}>
      <polyline points={scaled.map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2)).join(" ")} fill="none" stroke="var(--color-tint)" strokeWidth="2.5"
        strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={startX} cy={startY} r="2.5" fill="var(--color-green)" stroke="var(--color-surface)" strokeWidth="1" />
      <circle cx={endX} cy={endY} r="2.5" fill="var(--color-red)" stroke="var(--color-surface)" strokeWidth="1" />
    </svg>
  );
}
