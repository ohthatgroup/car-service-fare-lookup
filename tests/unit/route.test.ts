import { describe, expect, it } from "vitest";
import { parseTrack, tripIdOf } from "../../src/features/today/route";

describe("drive routes", () => {
  it("finds the Aximote trip a drive came from, when its key holds one", () => {
    expect(tripIdOf({ source: "aximote", source_key: "api:v1:abc-123" })).toBe("abc-123");
    expect(tripIdOf({ source: "aximote", source_key: "api:v1:2026-11-26T13:00:00.000Z" })).toBeNull();
    expect(tripIdOf({ source: "aximote", source_key: "api:2" })).toBeNull();
    expect(tripIdOf({ source: "aximote", source_key: "csv:1" })).toBeNull();
    expect(tripIdOf({ source: "manual_car_trip", source_key: "api:v1:abc" })).toBeNull();
    expect(tripIdOf({ source: "aximote", source_key: null })).toBeNull();
  });

  it("reads a GPX track in order, as longitude then latitude, skipping unusable points", () => {
    const gpx = `<?xml version="1.0"?><gpx><trk><trkseg>
      <trkpt lat="40.6345" lon="-73.996"><time>2026-11-26T13:00:00Z</time></trkpt>
      <trkpt lon='-73.98' lat='40.62'/>
      <trkpt lat="" lon="-73.9"/>
      <trkpt lat="95" lon="-73.9"/>
      <gpx:trkpt lat="40.6413" lon="-73.7781"></gpx:trkpt>
    </trkseg></trk></gpx>`;
    expect(parseTrack(gpx)).toEqual([[-73.996, 40.6345], [-73.98, 40.62], [-73.7781, 40.6413]]);
    expect(parseTrack("not a route")).toEqual([]);
  });

  it("thins a very long track evenly and keeps where it ended", () => {
    const gpx = Array.from({ length: 4001 }, (_, i) => `<trkpt lat="${40 + i / 10000}" lon="-73"/>`).join("");
    const track = parseTrack(gpx);
    expect(track.length).toBeLessThanOrEqual(1501);
    expect(track[0]).toEqual([-73, 40]);
    expect(track[track.length - 1]).toEqual([-73, 40.4]);
  });
});
