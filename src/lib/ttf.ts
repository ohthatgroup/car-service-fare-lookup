/** A TrueType font read far enough to set text in a PDF: which glyph draws each character, and how wide it is. */
export type Font = {
  /** The PostScript name the PDF gives the font. */
  name: string;
  data: Uint8Array;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  capHeight: number;
  bbox: [number, number, number, number];
  /** The glyph for a character, 0 where the font has none. */
  glyph: (codePoint: number) => number;
  /** A glyph's advance, in font units. */
  advance: (glyph: number) => number;
};

export function parseTtf(data: Uint8Array, name: string): Font {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const tables = new Map<string, number>();
  const count = view.getUint16(4);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0, data[at + 3] ?? 0);
    tables.set(tag, view.getUint32(at + 8));
  }
  const table = (tag: string) => {
    const at = tables.get(tag);
    if (at == null) throw new Error("The font has no " + tag + " table.");
    return at;
  };
  const head = table("head");
  const hhea = table("hhea");
  const hmtx = table("hmtx");
  const unitsPerEm = view.getUint16(head + 18);
  const bbox: Font["bbox"] = [view.getInt16(head + 36), view.getInt16(head + 38), view.getInt16(head + 40), view.getInt16(head + 42)];
  const ascent = view.getInt16(hhea + 4);
  const descent = view.getInt16(hhea + 6);
  const metrics = view.getUint16(hhea + 34);
  const os2 = tables.get("OS/2");
  const capHeight = os2 != null && view.getUint16(os2) >= 2 ? view.getInt16(os2 + 88) : Math.round(ascent * 0.7);
  const advance = (glyph: number) => view.getUint16(hmtx + 4 * Math.min(glyph, metrics - 1));
  return { name, data, unitsPerEm, ascent, descent, capHeight, bbox, glyph: cmap(view, table("cmap")), advance };
}

/** The character-to-glyph map: the full Unicode one (format 12) where there is one, else the basic one (format 4). */
function cmap(view: DataView, at: number): (codePoint: number) => number {
  const count = view.getUint16(at + 2);
  let basic: number | null = null;
  let full: number | null = null;
  for (let i = 0; i < count; i++) {
    const platform = view.getUint16(at + 4 + i * 8);
    const encoding = view.getUint16(at + 6 + i * 8);
    const sub = at + view.getUint32(at + 8 + i * 8);
    const format = view.getUint16(sub);
    if (format === 12 && (platform === 3 || platform === 0)) full ??= sub;
    if (format === 4 && ((platform === 3 && encoding === 1) || platform === 0)) basic ??= sub;
  }
  if (full != null) {
    const sub = full;
    const groups = view.getUint32(sub + 12);
    return code => {
      for (let i = 0; i < groups; i++) {
        const start = view.getUint32(sub + 16 + i * 12);
        const end = view.getUint32(sub + 20 + i * 12);
        if (code >= start && code <= end) return view.getUint32(sub + 24 + i * 12) + code - start;
      }
      return 0;
    };
  }
  if (basic == null) throw new Error("The font has no Unicode character map.");
  const sub = basic;
  const segments = view.getUint16(sub + 6) / 2;
  const ends = sub + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const offsets = deltas + segments * 2;
  return code => {
    if (code > 0xffff) return 0;
    for (let i = 0; i < segments; i++) {
      if (code > view.getUint16(ends + i * 2)) continue;
      const start = view.getUint16(starts + i * 2);
      if (code < start) return 0;
      const delta = view.getInt16(deltas + i * 2);
      const offset = view.getUint16(offsets + i * 2);
      if (!offset) return (code + delta) & 0xffff;
      const glyph = view.getUint16(offsets + i * 2 + offset + (code - start) * 2);
      return glyph ? (glyph + delta) & 0xffff : 0;
    }
    return 0;
  };
}
