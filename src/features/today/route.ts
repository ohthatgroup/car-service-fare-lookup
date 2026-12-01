import type { DriveRow } from "../ledger";

/** A point on a drive's route: longitude, then latitude, as maps take them. */
export type LngLat = [number, number];

/** The Aximote trip a saved drive came from, when its key holds one (older drives were keyed by their start time). */
export function tripIdOf(drive: Pick<DriveRow, "source" | "source_key">): string | null {
  if (drive.source !== "aximote" || !drive.source_key) return null;
  const id = /^api:[^:]+:([\w.:@-]{1,200})$/.exec(drive.source_key)?.[1];
  return id && !/^\d{4}-\d{2}-\d{2}T/.test(id) ? id : null;
}

const POINT = /<(?:[\w-]+:)?(?:trkpt|rtept)\b([^>]*)>/g;
const attribute = (attributes: string, name: string) => new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']*)[\"']").exec(attributes)?.[1];
/** Enough points to draw a city drive smoothly; a long trip is thinned evenly, keeping where it ended. */
const MAX_POINTS = 1500;

/** The track in an Aximote GPX export, in order. Points with no usable position are skipped. */
export function parseTrack(gpx: string): LngLat[] {
  const points: LngLat[] = [];
  for (const [, attributes = ""] of gpx.matchAll(POINT)) {
    const [rawLat, rawLon] = [attribute(attributes, "lat"), attribute(attributes, "lon")];
    if (!rawLat?.trim() || !rawLon?.trim()) continue;
    const [lat, lon] = [Number(rawLat), Number(rawLon)];
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    points.push([lon, lat]);
  }
  if (points.length <= MAX_POINTS) return points;
  const step = Math.ceil(points.length / MAX_POINTS);
  const last = points[points.length - 1] as LngLat;
  const thinned = points.filter((_, index) => index % step === 0);
  if (thinned[thinned.length - 1] !== last) thinned.push(last);
  return thinned;
}
