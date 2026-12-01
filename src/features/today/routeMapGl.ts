/**
 * The street map under a drive's route. Loaded only when a route is shown, so the map library stays out of
 * the rest of the app. Streets come from OpenFreeMap: free, no key, OpenStreetMap data.
 */
import { LngLatBounds, Map, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { LngLat } from "./route";

setWorkerUrl(workerUrl);

const STYLE = "https://tiles.openfreemap.org/styles/positron";
const TINT = "#007aff";

/** Draws the route in `container` and returns what removes it. `onError` runs if the map can't load at all. */
export function drawRoute(container: HTMLElement, points: LngLat[], { interactive, onError }: { interactive: boolean; onError: () => void }): () => void {
  const bounds = points.reduce((box, point) => box.extend(point), new LngLatBounds(points[0], points[0]));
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
  return () => map.remove();
}
