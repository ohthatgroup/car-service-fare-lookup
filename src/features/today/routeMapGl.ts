/**
 * The street map under a drive's route. Loaded only when a route is shown, so the map library stays out of
 * the rest of the app. Streets come from OpenFreeMap: free, no key, OpenStreetMap data.
 */
import { LngLatBounds, Map, Marker, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LngLat } from "./route";

setWorkerUrl(workerUrl);

const STYLE = "https://tiles.openfreemap.org/styles/positron";
const TINT = "#007aff";
const EMPTY = "#8e8e93";

/** A base's pin: a house on indigo. */
function house(): HTMLElement {
  const pin = document.createElement("div");
  pin.className = "home-pin";
  pin.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11.5 12 4l8.5 7.5M6 10v9.5h12V10"/></svg>';
  return pin;
}

/** Draws the route in `container` and returns what removes it. `onError` runs if the map can't load at all. */
export function drawRoute(container: HTMLElement, points: LngLat[], { interactive, empty = [], homes = [], onError }: { interactive: boolean; empty?: LngLat[][]; homes?: LngLat[]; onError: () => void }): () => void {
  const bounds = [...points, ...empty.flat()].reduce((box, point) => box.extend(point), new LngLatBounds(points[0], points[0]));
  const map = new Map({
    container,
    style: STYLE,
    bounds,
    fitBoundsOptions: { padding: interactive ? 48 : 20, maxZoom: 16 },
    interactive,
    attributionControl: { compact: true },
    pitchWithRotate: false,
    dragRotate: false,
  });
  let loaded = false;
  map.on("error", () => { if (!loaded) onError(); });
  // The credit for the streets stays as its small (i), which opens it, rather than a line across the map.
  const fold = () => container.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  // Marks the map as drawn, streets and route, for the iPhone tests' screenshots.
  map.once("idle", () => {
    fold();
    container.dataset.ready = "true";
  });
  map.on("load", () => {
    loaded = true;
    fold();
    map.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points } } });
    const round = { "line-join": "round", "line-cap": "round" } as const;
    if (empty.length) {
      map.addSource("empty", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: empty } } });
      map.addLayer({ id: "empty-casing", type: "line", source: "empty", layout: round, paint: { "line-color": "#ffffff", "line-width": 7 } });
      map.addLayer({ id: "empty", type: "line", source: "empty", layout: round, paint: { "line-color": EMPTY, "line-width": 4 } });
    }
    map.addLayer({ id: "route-casing", type: "line", source: "route", layout: round, paint: { "line-color": "#ffffff", "line-width": interactive ? 9 : 7 } });
    map.addLayer({ id: "route", type: "line", source: "route", layout: round, paint: { "line-color": TINT, "line-width": interactive ? 5 : 4 } });
    map.addSource("ends", {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { end: "start" }, geometry: { type: "Point", coordinates: points[0] } },
          { type: "Feature", properties: { end: "end" }, geometry: { type: "Point", coordinates: points[points.length - 1] } },
        ],
      },
    });
    map.addLayer({
      id: "ends", type: "circle", source: "ends",
      paint: { "circle-radius": interactive ? 7 : 5, "circle-color": ["match", ["get", "end"], "start", "#34c759", "#ff3b30"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 },
    });
  });
  for (const home of homes) new Marker({ element: house() }).setLngLat(home).addTo(map);
  return () => map.remove();
}
