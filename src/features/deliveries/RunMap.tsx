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
export function RunMap({ view, onPick }: { view: MapView; onPick: (n: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const handle = useRef<RunMapHandle | null>(null);
  const latest = useRef(view);
  const pick = useRef(onPick);
  const [failed, setFailed] = useState(() => !webgl());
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
