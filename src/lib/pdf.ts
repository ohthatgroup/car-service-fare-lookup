import type { Font } from "./ttf";

// A small PDF writer: pages of filled shapes, strokes and text set in embedded TrueType fonts. Enough for a
// report laid out like the app, without a PDF library in the bundle. Coordinates are points from the top left.

export type Rgb = readonly [number, number, number];
export type TextOptions = { font: string; size: number; color?: Rgb; align?: "left" | "right" | "center" };

const num = (n: number) => (Math.round(n * 100) / 100).toString();
const color = ([r, g, b]: Rgb) => [r, g, b].map(part => num(part / 255)).join(" ");
const hex4 = (n: number) => n.toString(16).padStart(4, "0");
/** How far a quarter circle's control points sit from its ends, as a share of the radius. */
const KAPPA = 0.5523;

/** A font ready to embed: its file, compressed when the browser can, and the glyphs used so far. */
export type EmbeddedFont = { font: Font; file: Uint8Array; compressed: boolean };

/** Compresses a font file for embedding, where the runtime can. */
export async function embedFont(font: Font): Promise<EmbeddedFont> {
  if (typeof CompressionStream === "undefined") return { font, file: font.data, compressed: false };
  const stream = new Blob([font.data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return { font, file: new Uint8Array(await new Response(stream).arrayBuffer()), compressed: true };
}

export class Page {
  readonly ops: string[] = [];
  constructor(private readonly doc: PdfDoc) {}

  private y(top: number) {
    return this.doc.pageHeight - top;
  }

  /** A filled rectangle, its corners rounded by `radius`. */
  rect(x: number, top: number, width: number, height: number, fill: Rgb, radius = 0) {
    this.ops.push(color(fill) + " rg");
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    if (!r) {
      this.ops.push([x, this.y(top + height), width, height].map(num).join(" ") + " re f");
      return;
    }
    const [l, t, rt, b] = [x, this.y(top), x + width, this.y(top + height)];
    const k = r * KAPPA;
    this.ops.push(
      [num(l + r), num(t), "m"].join(" "),
      [num(rt - r), num(t), "l"].join(" "),
      [rt - r + k, t, rt, t - r + k, rt, t - r].map(num).join(" ") + " c",
      [num(rt), num(b + r), "l"].join(" "),
      [rt, b + r - k, rt - r + k, b, rt - r, b].map(num).join(" ") + " c",
      [num(l + r), num(b), "l"].join(" "),
      [l + r - k, b, l, b + r - k, l, b + r].map(num).join(" ") + " c",
      [num(l), num(t - r), "l"].join(" "),
      [l, t - r + k, l + r - k, t, l + r, t].map(num).join(" ") + " c",
      "h f",
    );
  }

  /** A JPEG the document holds (see PdfDoc.jpeg), drawn into the box given. */
  image(name: string, x: number, top: number, width: number, height: number) {
    this.ops.push("q " + [width, 0, 0, height, x, this.y(top + height)].map(num).join(" ") + " cm /" + name + " Do Q");
  }

  /** A filled circle. */
  circle(cx: number, top: number, r: number, fill: Rgb) {
    this.rect(cx - r, top - r, r * 2, r * 2, fill, r);
  }

  /** A line across, `width` thick. */
  line(x1: number, top1: number, x2: number, top2: number, stroke: Rgb, width = 0.5) {
    this.ops.push(color(stroke) + " RG", num(width) + " w 0 J", [x1, this.y(top1)].map(num).join(" ") + " m", [x2, this.y(top2)].map(num).join(" ") + " l S");
  }

  /** An arc stroked with round ends, clockwise from the top, `share` of the way round (0 to 1). */
  arc(cx: number, top: number, r: number, share: number, stroke: Rgb, width: number) {
    const turn = Math.max(0, Math.min(1, share)) * Math.PI * 2;
    if (turn <= 0) return;
    const cy = this.y(top);
    // On the page, y grows upward: the top of the circle is +90°, and clockwise is decreasing angles.
    const point = (angle: number) => [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
    const parts = Math.ceil(turn / (Math.PI / 2));
    const step = turn / parts;
    const k = (4 / 3) * Math.tan(step / 4);
    let angle = Math.PI / 2;
    const [sx, sy] = point(angle);
    const path = [num(sx) + " " + num(sy) + " m"];
    for (let i = 0; i < parts; i++) {
      const next = angle - step;
      const [x0, y0] = point(angle);
      const [x3, y3] = point(next);
      const c1 = [x0 + k * r * Math.sin(angle), y0 - k * r * Math.cos(angle)];
      const c2 = [x3 - k * r * Math.sin(next), y3 + k * r * Math.cos(next)];
      path.push([...c1, ...c2, x3, y3].map(num).join(" ") + " c");
      angle = next;
    }
    this.ops.push(color(stroke) + " RG", num(width) + " w 1 J", ...path, "S");
  }

  /** Text on a baseline at `top`. Characters the font lacks are left out. */
  text(text: string, x: number, top: number, { font, size, color: fill = [0, 0, 0], align = "left" }: TextOptions) {
    const used = this.doc.font(font);
    const width = this.doc.width(text, font, size);
    const left = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    let glyphs = "";
    for (const char of text) {
      const glyph = used.font.glyph(char.codePointAt(0) ?? 0);
      if (!glyph) continue;
      used.glyphs.set(glyph, char);
      glyphs += hex4(glyph);
    }
    if (!glyphs) return;
    this.ops.push(color(fill) + " rg", "BT /" + used.ref + " " + num(size) + " Tf " + num(left) + " " + num(this.y(top)) + " Td <" + glyphs + "> Tj ET");
  }
}

type FontUse = { ref: string; font: Font; embedded: EmbeddedFont; glyphs: Map<number, string> };

export class PdfDoc {
  readonly pages: Page[] = [];
  private readonly fonts = new Map<string, FontUse>();
  private readonly images: { name: string; data: Uint8Array; width: number; height: number }[] = [];

  constructor(fonts: Record<string, EmbeddedFont>, readonly pageWidth = 612, readonly pageHeight = 792, private readonly title = "") {
    Object.entries(fonts).forEach(([key, embedded], index) =>
      this.fonts.set(key, { ref: "F" + (index + 1), font: embedded.font, embedded, glyphs: new Map() }));
  }

  font(key: string): FontUse {
    const used = this.fonts.get(key);
    if (!used) throw new Error("No font " + key);
    return used;
  }

  /** Takes in a JPEG to draw on pages; returns its name for Page.image, and its size in pixels. Null if it isn't a JPEG. */
  jpeg(data: Uint8Array): { name: string; width: number; height: number } | null {
    const size = jpegSize(data);
    if (!size) return null;
    const name = "Im" + (this.images.length + 1);
    this.images.push({ name, data, ...size });
    return { name, ...size };
  }

  page(): Page {
    const page = new Page(this);
    this.pages.push(page);
    return page;
  }

  /** How wide `text` sets, in points. */
  width(text: string, font: string, size: number): number {
    const { font: face } = this.font(font);
    let units = 0;
    for (const char of text) {
      const glyph = face.glyph(char.codePointAt(0) ?? 0);
      if (glyph) units += face.advance(glyph);
    }
    return (units * size) / face.unitsPerEm;
  }

  /**
   * `text` set in lines no wider than `max` points, broken between words; a word longer than a line is broken
   * where it reaches the edge. Nothing is left out.
   */
  lines(text: string, font: string, size: number, max: number): string[] {
    const out: string[] = [];
    let line = "";
    for (const word of text.trim().split(/\s+/).filter(Boolean)) {
      const joined = line ? line + " " + word : word;
      if (this.width(joined, font, size) <= max) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      // A word wider than a whole line is cut where it meets the edge and carried on below.
      let rest = word;
      while (this.width(rest, font, size) > max) {
        const chars = [...rest];
        let take = Math.max(1, chars.length - 1);
        while (take > 1 && this.width(chars.slice(0, take).join(""), font, size) > max) take--;
        out.push(chars.slice(0, take).join(""));
        rest = chars.slice(take).join("");
      }
      line = rest;
    }
    if (line || !out.length) out.push(line);
    return out;
  }

  /** The finished file. */
  bytes(): Uint8Array {
    const encoder = new TextEncoder();
    const chunks: Uint8Array[] = [];
    let length = 0;
    const offsets: number[] = [];
    const push = (part: string | Uint8Array) => {
      const bytes = typeof part === "string" ? encoder.encode(part) : part;
      chunks.push(bytes);
      length += bytes.length;
    };
    const objects: (string | Uint8Array)[][] = [];
    const add = (...parts: (string | Uint8Array)[]) => {
      objects.push(parts);
      return objects.length;
    };
    const stream = (dict: string, body: Uint8Array | string) => {
      const bytes = typeof body === "string" ? encoder.encode(body) : body;
      return ["<< " + dict + " /Length " + bytes.length + " >>\nstream\n", bytes, "\nendstream"];
    };

    // Reserved first: the catalog and the page tree, which point at objects made after them.
    const catalog = add("");
    const tree = add("");
    const fontRefs: string[] = [];
    for (const use of this.fonts.values()) {
      const { font, embedded } = use;
      const scale = 1000 / font.unitsPerEm;
      const file = add(...stream("/Length1 " + font.data.length + (embedded.compressed ? " /Filter /FlateDecode" : ""), embedded.file));
      const descriptor = add("<< /Type /FontDescriptor /FontName /" + font.name + " /Flags 32 /FontBBox [" + font.bbox.map(n => Math.round(n * scale)).join(" ")
        + "] /ItalicAngle 0 /Ascent " + Math.round(font.ascent * scale) + " /Descent " + Math.round(font.descent * scale)
        + " /CapHeight " + Math.round(font.capHeight * scale) + " /StemV 80 /FontFile2 " + file + " 0 R >>");
      const glyphs = [...use.glyphs.keys()].sort((a, b) => a - b);
      const widths = glyphs.map(glyph => glyph + " [" + Math.round(font.advance(glyph) * scale) + "]").join(" ");
      const cid = add("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /" + font.name + " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>"
        + " /FontDescriptor " + descriptor + " 0 R /W [" + widths + "] /CIDToGIDMap /Identity >>");
      const unicode = add(...stream("", toUnicode(use.glyphs)));
      fontRefs.push("/" + use.ref + " " + add("<< /Type /Font /Subtype /Type0 /BaseFont /" + font.name + " /Encoding /Identity-H /DescendantFonts [" + cid
        + " 0 R] /ToUnicode " + unicode + " 0 R >>") + " 0 R");
    }
    const imageRefs = this.images.map(image => "/" + image.name + " " + add(...stream("/Type /XObject /Subtype /Image /Width " + image.width + " /Height " + image.height
      + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", image.data)) + " 0 R");
    const resources = "<< /Font << " + fontRefs.join(" ") + " >>" + (imageRefs.length ? " /XObject << " + imageRefs.join(" ") + " >>" : "") + " >>";
    const kids = this.pages.map(page => {
      const content = add(...stream("", page.ops.join("\n")));
      return add("<< /Type /Page /Parent " + tree + " 0 R /MediaBox [0 0 " + this.pageWidth + " " + this.pageHeight + "] /Resources " + resources + " /Contents " + content + " 0 R >>");
    });
    objects[catalog - 1] = ["<< /Type /Catalog /Pages " + tree + " 0 R >>"];
    objects[tree - 1] = ["<< /Type /Pages /Kids [" + kids.map(kid => kid + " 0 R").join(" ") + "] /Count " + kids.length + " >>"];
    const info = add("<< /Producer (FareLookup) /Title " + utf16(this.title) + " >>");

    push("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n");
    objects.forEach((parts, index) => {
      offsets.push(length);
      push(index + 1 + " 0 obj\n");
      parts.forEach(push);
      push("\nendobj\n");
    });
    const xref = length;
    push("xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n" + offsets.map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join(""));
    push("trailer\n<< /Size " + (objects.length + 1) + " /Root " + catalog + " 0 R /Info " + info + " 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    const out = new Uint8Array(length);
    let at = 0;
    for (const chunk of chunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  }
}

/** A string as the PDF's UTF-16 hex text. */
function utf16(text: string): string {
  let out = "<FEFF";
  for (let i = 0; i < text.length; i++) out += hex4(text.charCodeAt(i));
  return out + ">";
}

/** Which character each glyph stands for, so text copies and searches as written. */
function toUnicode(glyphs: Map<number, string>): string {
  const entries = [...glyphs].sort((a, b) => a[0] - b[0]);
  const blocks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const part = entries.slice(i, i + 100);
    blocks.push(part.length + " beginbfchar\n" + part.map(([glyph, char]) => "<" + hex4(glyph) + "> " + utf16(char).replace("<FEFF", "<")).join("\n") + "\nendbfchar");
  }
  return "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n"
    + "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n" + blocks.join("\n")
    + "\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
}

/** A JPEG's width and height in pixels, from its frame header; null if the bytes aren't a colour JPEG. */
export function jpegSize(data: Uint8Array): { width: number; height: number } | null {
  if (data[0] !== 0xff || data[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1] ?? 0;
    const length = ((data[at + 2] ?? 0) << 8) | (data[at + 3] ?? 0);
    // A frame header (SOF0 to SOF15, except the DHT, JPG and DAC markers) holds the size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = ((data[at + 5] ?? 0) << 8) | (data[at + 6] ?? 0);
      const width = ((data[at + 7] ?? 0) << 8) | (data[at + 8] ?? 0);
      return data[at + 9] === 3 && width && height ? { width, height } : null;
    }
    at += 2 + length;
  }
  return null;
}
