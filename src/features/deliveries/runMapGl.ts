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
export type MapView = { pins: MapPin[]; leg: LngLat[] | null; from: LngLat | null; here: LngLat | null; end: LngLat | null; bottom: number };

export type RunMapHandle = { update(view: MapView): void; recenter(): void; remove(): void };

export function createRunMap(container: HTMLElement, view: MapView, { onPick, onError }: { onPick: (n: number) => void; onError: () => void }): RunMapHandle {
  const map = new Map({ container, style: STYLE, center: view.pins.find(pin => pin.state === "current")?.at ?? view.pins[0]?.at ?? [-73.95, 40.7], zoom: 15,
    attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false });
  let loaded = false;
  map.on("error", () => { if (!loaded) onError(); });
  const markers = new globalThis.Map<number, { marker: Marker; element: HTMLButtonElement }>();
  let latest = view;
  let hereMarker: Marker | null = null;
  let endMarker: Marker | null = null;
  let framed: number | null = null;
  let framedHere = false;
  // Once the driver moves the map themselves, it stays where they put it until the next stop.
  let touched = false;
  let followedAt = 0;
  map.on("dragstart", () => { touched = true; });
  map.on("zoomstart", event => { if ((event as { originalEvent?: unknown }).originalEvent) touched = true; });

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
      // Only the pin's own classes change: the map keeps its own on the element, which hold the pin to its place.
      element.classList.remove("run-pin-current", "run-pin-open", "run-pin-done");
      element.classList.add("run-pin", "run-pin-" + pin.state);
      element.style.zIndex = pin.state === "current" ? "2" : pin.state === "open" ? "1" : "0";
    }
    if (loaded) {
      const source = map.getSource("leg");
      const data = { type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: next.leg ?? [] } };
      if (source && "setData" in source) (source as { setData: (value: typeof data) => void }).setData(data);
    }
    if (next.end && !endMarker) {
      const flag = document.createElement("div");
      flag.classList.add("run-end");
      flag.setAttribute("aria-label", "End");
      endMarker = new Marker({ element: flag }).setLngLat(next.end).addTo(map);
    } else if (next.end) endMarker?.setLngLat(next.end);
    if (next.here) {
      if (!hereMarker) {
        const dot = document.createElement("div");
        dot.classList.add("run-here");
        dot.setAttribute("aria-label", "You");
        hereMarker = new Marker({ element: dot }).setLngLat(next.here).addTo(map);
      } else hereMarker.setLngLat(next.here);
    }
    const current = next.pins.find(pin => pin.state === "current");
    if (!current) return;
    const stopChanged = current.n !== framed;
    framed = current.n;
    if (stopChanged) touched = false;
    // A new stop is framed with the driver (or, before the phone knows where they are, the last stop), above the card.
    // As the driver moves, the frame follows them, a few seconds apart, unless they've moved the map themselves.
    const follow = !!next.here && !touched && Date.now() - followedAt > 3000;
    if (!stopChanged && !(next.here && !framedHere) && !follow) return;
    framedHere = !!next.here;
    followedAt = Date.now();
    const near = next.here && distanceKm(next.here, current.at) < 8 ? next.here : null;
    const points = [current.at, ...(near ? [near] : next.from ? [next.from] : [])];
    const bounds = points.reduce((box, point) => box.extend(point), new LngLatBounds(current.at, current.at));
    map.fitBounds(bounds, { padding: { top: 110, bottom: next.bottom + 40, left: 50, right: 50 }, maxZoom: 16.5, duration: loaded ? (stopChanged ? 600 : 1000) : 0 });
  };

  map.once("idle", () => { container.dataset.ready = "true"; });
  map.on("load", () => {
    loaded = true;
    framed = null;
    container.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    addStreetDetail(map);
    map.addSource("leg", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: latest.leg ?? [] } } });
    const round = { "line-join": "round", "line-cap": "round" } as const;
    map.addLayer({ id: "leg-casing", type: "line", source: "leg", layout: round, paint: { "line-color": "#ffffff", "line-width": 9 } });
    map.addLayer({ id: "leg", type: "line", source: "leg", layout: round, paint: { "line-color": "#007aff", "line-width": 5 } });
    draw(latest);
  });
  draw(view);
  return {
    update: draw,
    // Back on the driver and the stop, following again.
    recenter: () => { touched = false; framed = null; framedHere = false; followedAt = 0; draw(latest); },
    remove: () => map.remove(),
  };
}

function distanceKm(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** One-way arrows along the streets and house numbers on the buildings, once zoomed in to street level. */
function addStreetDetail(map: Map) {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const pen = canvas.getContext("2d");
  if (pen) {
    pen.strokeStyle = "#6e6e73";
    pen.lineWidth = 2.5;
    pen.lineCap = pen.lineJoin = "round";
    pen.beginPath();
    pen.moveTo(8, 6); pen.lineTo(15, 12); pen.lineTo(8, 18);
    pen.stroke();
    map.addImage("one-way", pen.getImageData(0, 0, size, size), { pixelRatio: 2 });
  }
  const streets = ["match", ["get", "class"], ["minor", "service", "primary", "secondary", "tertiary", "trunk"], true, false];
  for (const [id, way, turn] of [["one-way", 1, 0], ["one-way-back", -1, 180]] as const) {
    map.addLayer({
      id, type: "symbol", source: "openmaptiles", "source-layer": "transportation", minzoom: 15,
      filter: ["all", ["==", ["get", "oneway"], way], streets] as never,
      layout: { "symbol-placement": "line", "symbol-spacing": 70, "icon-image": "one-way", "icon-rotate": turn, "icon-rotation-alignment": "map", "icon-padding": 0 },
    });
  }
  map.addLayer({
    id: "house-numbers", type: "symbol", source: "openmaptiles", "source-layer": "housenumber", minzoom: 16,
    layout: { "text-field": ["get", "housenumber"], "text-font": ["Noto Sans Regular"], "text-size": 10.5, "text-padding": 2 },
    paint: { "text-color": "#6e6e73", "text-halo-color": "#ffffff", "text-halo-width": 1.2 },
  });
}
