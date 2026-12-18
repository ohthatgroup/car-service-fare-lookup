// A delivery run's report as a PDF, laid out like the report screen: the counts, then what wasn't delivered,
// then what was. Loaded only when a report is shared.
import { geistBold, geistMedium } from "../../lib/fonts";
import { embedFont, PdfDoc, type Page, type Rgb } from "../../lib/pdf";
import { parseTtf } from "../../lib/ttf";
import { tally, type Marks, type Plan } from "./plan";
import { markLine, reportLines, runTime } from "./report";

const BG: Rgb = [242, 242, 247];
const SURFACE: Rgb = [255, 255, 255];
const LABEL: Rgb = [0, 0, 0];
const LABEL_2: Rgb = [138, 138, 142];
const SEPARATOR: Rgb = [218, 218, 221];
const GREEN: Rgb = [52, 199, 89];
const ORANGE: Rgb = [255, 149, 0];
const W = 612, H = 792, M = 40, TOP = 44, BOTTOM = H - 52;

async function font(url: string, name: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("No signal. Try again.");
  return embedFont(parseTtf(new Uint8Array(await response.arrayBuffer()), name));
}

export async function reportPdf(title: string, plan: Plan, marks: Marks, photos: ReadonlyMap<number, string> = new Map(), brand = "FareLookup"): Promise<Uint8Array> {
  const [regular, bold] = await Promise.all([font(geistMedium, "Geist-Medium"), font(geistBold, "Geist-Bold")]);
  const doc = new PdfDoc({ regular, bold }, W, H, title);
  let page: Page = doc.page();
  let y = TOP;
  page.rect(0, 0, W, H, BG);
  const fresh = () => { page = doc.page(); page.rect(0, 0, W, H, BG); y = TOP; };
  const text = (value: string, x: number, top: number, size: number, options: { bold?: boolean; color?: Rgb; align?: "left" | "right" } = {}) =>
    page.text(value, x, top, { font: options.bold ? "bold" : "regular", size, color: options.color ?? LABEL, align: options.align });

  text(brand, M, y + 10, 10, { color: LABEL_2 });
  text(title, M, y + 40, 26, { bold: true });
  y += 64;
  const counts = tally(plan, marks);
  const cards = [[String(counts.delivered), "Delivered", LABEL], [String(counts.missed), "Not delivered", counts.missed ? ORANGE : LABEL], [runTime(plan, marks), "Time", LABEL]] as const;
  const cardW = (W - M * 2 - 24) / 3;
  cards.forEach(([value, label, color], i) => {
    const x = M + i * (cardW + 12);
    page.rect(x, y, cardW, 64, SURFACE, 14);
    text(value, x + 16, y + 30, 20, { bold: true, color });
    text(label, x + 16, y + 50, 10, { color: LABEL_2 });
  });
  y += 90;

  const lines = reportLines(plan, marks);
  const groups = [["Not delivered", lines.filter(line => line.mark?.status === "missed")], ["Not marked", lines.filter(line => !line.mark)], ["Delivered", lines.filter(line => line.mark?.status === "delivered")]] as const;
  for (const [heading, rows] of groups) {
    if (!rows.length) continue;
    if (y + 60 > BOTTOM) fresh();
    text(heading.toUpperCase(), M + 16, y + 10, 9, { color: LABEL_2 });
    y += 18;
    for (const row of rows) {
      const detail = doc.lines(markLine(row.mark), "regular", 10, W - M * 2 - 60);
      const src = photos.get(row.id);
      const picture = src ? doc.jpeg(Uint8Array.from(atob(src.split(",")[1] ?? ""), ch => ch.charCodeAt(0))) : null;
      const scale = picture ? Math.min(240 / picture.width, 160 / picture.height) : 0;
      const photoHeight = picture ? picture.height * scale + 10 : 0;
      const height = 22 + 14 + detail.length * 13 + 8 + photoHeight;
      if (y + height > BOTTOM) { fresh(); text(heading.toUpperCase() + " (CONTINUED)", M + 16, y + 10, 9, { color: LABEL_2 }); y += 18; }
      page.rect(M, y, W - M * 2, height, SURFACE, 10);
      page.circle(M + 18, y + 14, 4, row.mark?.status === "delivered" ? GREEN : row.mark ? ORANGE : SEPARATOR);
      text(row.stop + "  " + row.name, M + 32, y + 18, 11.5, { bold: true });
      text(row.address, M + 32, y + 33, 10, { color: LABEL_2 });
      detail.forEach((line, i) => text(line, M + 32, y + 47 + i * 13, 10, { color: row.mark?.status === "missed" ? ORANGE : LABEL_2 }));
      if (picture) page.image(picture.name, M + 32, y + 22 + 14 + detail.length * 13 + 8, picture.width * scale, picture.height * scale);
      y += height + 6;
    }
    y += 14;
  }
  return doc.bytes();
}
