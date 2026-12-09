import { useEffect, useRef, useState } from "react";
import type { LngLat } from "./plan";
import type { MapView, RunMapHandle } from "./runMapGl";

/** Where the phone is, while the run is open. Null until the phone says, or if it isn't allowed to. */
export function useHere(): LngLat | null {
  const [here, setHere] = useState<LngLat | null>(null);
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      position => setHere([Math.round(position.coords.longitude * 1e5) / 1e5, Math.round(position.coords.latitude * 1e5) / 1e5]),
      () => undefined,
      // Always a fresh fix, so the dot moves with the driver.
      { enableHighAccuracy: true, maximumAge: 0 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);
  return here;
}

function webgl(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/** The run's street map. Where a map can't be drawn, the stops' pins alone, placed as they lie. */
export function RunMap({ view, onPick, recenter = 0 }: { view: MapView; onPick: (n: number) => void; recenter?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<RunMapHandle | null>(null);
  const latest = useRef(view);
  const pick = useRef(onPick);
  const [failed, setFailed] = useState(() => !webgl());
  useEffect(() => {
    if (recenter) handle.current?.recenter();
  }, [recenter]);
  useEffect(() => {
    latest.current = view;
    pick.current = onPick;
    handle.current?.update(view);
  }, [view, onPick]);
  useEffect(() => {
    const container = ref.current;
    if (failed || !container) return;
    let gone = false;
    import("./runMapGl").then(({ createRunMap }) => {
      if (!gone) handle.current = createRunMap(container, latest.current, { onPick: n => pick.current(n), onError: () => setFailed(true) });
    }).catch(() => setFailed(true));
    return () => {
      gone = true;
      handle.current?.remove();
      handle.current = null;
    };
  }, [failed]);
  if (failed) return <PinsOnly view={view} onPick={onPick} />;
  // The map styles its own box as relative, so the box that fills the screen is the one around it.
  return (
    <div className="absolute inset-0 isolate">
      <div ref={ref} data-map className="run-map size-full" />
    </div>
  );
}

function PinsOnly({ view, onPick }: { view: MapView; onPick: (n: number) => void }) {
  const shown = view.pins.filter(pin => pin.state !== "done");
  if (!shown.length) return <div data-map data-ready="true" className="absolute inset-0 bg-fill" />;
  const lats = shown.map(pin => pin.at[1]);
  const lngs = shown.map(pin => pin.at[0]);
  const squeeze = Math.cos(((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI / 180);
  const x0 = Math.min(...lngs) * squeeze, y0 = -Math.max(...lats);
  const span = Math.max((Math.max(...lngs) - Math.min(...lngs)) * squeeze, Math.max(...lats) - Math.min(...lats)) || 0.001;
  return (
    <div data-map data-ready="true" className="absolute inset-x-0 top-0 bg-fill" style={{ bottom: 0 }}>
      <div className="absolute inset-x-8 top-24" style={{ bottom: view.bottom + 40 }}>
        {shown.map(pin => (
          <button key={pin.n} type="button" onClick={() => onPick(pin.n)} aria-label={"Stop " + pin.n}
            className={"run-pin run-pin-" + pin.state + " absolute -translate-x-1/2 -translate-y-1/2"}
            style={{ left: ((pin.at[0] * squeeze - x0) / span) * 100 + "%", top: ((-pin.at[1] - y0) / span) * 100 + "%" }}>{pin.n}</button>
        ))}
      </div>
    </div>
  );
}

const meters = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * 84300, (a[1] - b[1]) * 110540);

/**
 * The drive from where the phone is to the stop, along the streets, drawn again as the driver moves (at most every
 * 10 seconds, and only after moving 30 meters). Until the streets answer, the planned line from the nearest point on
 * it, or a straight line.
 */
export function useLiveLeg(here: LngLat | null, to: LngLat | null, planned: LngLat[] | null): LngLat[] | null {
  const [line, setLine] = useState<{ for: string; from: LngLat; points: LngLat[] } | null>(null);
  const asked = useRef<{ for: string; at: number } | null>(null);
  const key = to ? to.join(",") : "";
  useEffect(() => {
    if (!here || !to) return;
    const same = line?.for === key;
    if (same && meters(line.from, here) < 30) return;
    // A new stop is asked for at once; the same stop again only every 10 seconds.
    const last = asked.current;
    if (last && last.for === key && Date.now() - last.at < 10000) return;
    asked.current = { for: key, at: Date.now() };
    import("./newRun").then(({ drivingLegs }) => drivingLegs([here, to])).then(legs => {
      const points = legs?.[0];
      if (points && points.length > 1) setLine({ for: key, from: here, points });
    }, () => undefined);
  }, [here, to, key, line]);
  if (!here || !to) return planned;
  if (line?.for === key) return [here, ...line.points];
  // Meanwhile: the planned line from its point nearest the driver, else straight to the stop.
  if (planned && planned.length > 1) {
    let nearest = 0;
    planned.forEach((point, i) => { if (meters(point, here) < meters(planned[nearest] as LngLat, here)) nearest = i; });
    if (meters(planned[nearest] as LngLat, here) < 150) return [here, ...planned.slice(nearest)];
  }
  return [here, to];
}
