/**
 * Displacement map for a glass lens on a rounded rectangle, after Aave's "Building glass for the web".
 * Each pixel's red and green channels say how far, and which way, to look for the content it shows:
 * 128 is "stay put". Within `bezel` pixels of the rim the lens looks inward, so content near the edge is
 * stretched outward, as light bends through the thick edge of glass. Pure numbers, so it can be tested.
 */
export function lensMap(width: number, height: number, radius: number, bezel: number): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(width * height * 4);
  const r = Math.min(radius, width / 2, height / 2);
  const halfW = width / 2;
  const halfH = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Position from the centre, folded into one quarter (the shape is symmetric).
      const px = x + 0.5 - halfW;
      const py = y + 0.5 - halfH;
      const qx = Math.abs(px) - (halfW - r);
      const qy = Math.abs(py) - (halfH - r);
      let distance: number; // from the rim, inward
      let nx: number; // inward direction
      let ny: number;
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy) || 1;
        distance = r - len;
        nx = (-qx / len) * Math.sign(px);
        ny = (-qy / len) * Math.sign(py);
      } else if (qx > qy) {
        distance = r - qx;
        nx = -Math.sign(px);
        ny = 0;
      } else {
        distance = r - qy;
        nx = 0;
        ny = -Math.sign(py);
      }
      // Strongest at the rim, fading to nothing `bezel` pixels in, on a smooth convex curve.
      const t = distance < 0 ? 0 : Math.max(0, 1 - distance / bezel);
      const strength = t * t * (3 - 2 * t);
      const i = (y * width + x) * 4;
      data[i] = 128 + Math.round(127 * strength * nx);
      data[i + 1] = 128 + Math.round(127 * strength * ny);
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  return data;
}
