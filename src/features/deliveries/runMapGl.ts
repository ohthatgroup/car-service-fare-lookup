/**
 * The street map under a delivery run: a numbered pin for each stop still to do, the current one large, and the
 * drive to it. Loaded only when a run is open. Streets come from OpenFreeMap, as on a drive's route.
 */
import { LngLatBounds, Map, Marker, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LngLat } from "./plan";

setWorkerUrl(workerUrl);

const STYLE = "https://tiles.openfreemap.org/styles/positron";

export type MapPin = { n: number; at: LngLat; state: "current" | "open" | "done" };
export type MapView = { pins: MapPin[]; leg: LngLat[] | null; from: LngLat | null; bottom: number };

export type RunMapHandle = { update(view: MapView): void; remove(): void };

export function createRunMap(container: HTMLElement, view: MapView, { onPick, onError }: { onPick: (n: number) => void; onError: () => void }): RunMapHandle {
  const map = new Map({ container, style: STYLE, center: view.pins.find(pin => pin.state === "current")?.at ?? view.pins[0]?.at ?? [-73.95, 40.7], zoom: 15,
    attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false });
  let loaded = false;
  map.on("error", () => { if (!loaded) onError(); });
  const markers = new globalThis.Map<number, { marker: Marker; element: HTMLButtonElement }>();
  let latest = view;

  const draw = (next: MapView) => {
    latest = next;
    for (const pin of next.pins) {
      let entry = markers.get(pin.n);
      if (!entry) {
        const element = document.createElement("button");
        element.type = "button";
        element.addEventListener("click", event => { event.stopPropagation(); onPick(pin.n); });
        entry = { element, marker: new Marker({ element }).setLngLat(pin.at).addTo(map) };
        markers.set(pin.n, entry);
      }
      const { element } = entry;
      element.textContent = String(pin.n);
      element.setAttribute("aria-label", "Stop " + pin.n);
      element.className = "run-pin run-pin-" + pin.state;
      element.style.zIndex = pin.state === "current" ? "2" : pin.state === "open" ? "1" : "0";
    }
    if (loaded) {
      const source = map.getSource("leg");
      const data = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: next.leg ?? [] } };
      if (source && "setData" in source) (source as { setData: (value: typeof data) => void }).setData(data);
    }
    const current = next.pins.find(pin => pin.state === "current");
    if (!current) return;
    // The current stop and where the driver last was, both in the open space above the card.
    const points = [current.at, ...(next.from ? [next.from] : [])];
    const bounds = points.reduce((box, point) => box.extend(point), new LngLatBounds(current.at, current.at));
    map.fitBounds(bounds, { padding: { top: 110, bottom: next.bottom + 40, left: 50, right: 50 }, maxZoom: 16.5, duration: loaded ? 600 : 0 });
  };

  map.once("idle", () => { container.dataset.ready = "true"; });
  map.on("load", () => {
    loaded = true;
    container.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    map.addSource("leg", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: latest.leg ?? [] } } });
    const round = { "line-join": "round", "line-cap": "round" } as const;
    map.addLayer({ id: "leg-casing", type: "line", source: "leg", layout: round, paint: { "line-color": "#ffffff", "line-width": 9 } });
    map.addLayer({ id: "leg", type: "line", source: "leg", layout: round, paint: { "line-color": "#007aff", "line-width": 5 } });
    draw(latest);
  });
  draw(view);
  return { update: draw, remove: () => map.remove() };
}
