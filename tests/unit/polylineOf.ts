/** Google's encoded polyline for "latitude, longitude" points, the way the kept drives carry their road. */
export function polylineOf(points: readonly (readonly [number, number])[]): string {
  let last = [0, 0];
  let text = "";
  for (const point of points) {
    const at = point.map(value => Math.round(value * 1e5));
    for (const index of [0, 1]) {
      const step = (at[index] ?? 0) - (last[index] ?? 0);
      let value = step < 0 ? ~(step << 1) : step << 1;
      while (value >= 0x20) { text += String.fromCharCode((0x20 | (value & 0x1f)) + 63); value >>= 5; }
      text += String.fromCharCode(value + 63);
    }
    last = at;
  }
  return text;
}
