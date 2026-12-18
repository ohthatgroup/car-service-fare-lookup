// A picked report as a PDF, laid out like the screen: the figures, the car, each ride with its own lines, the rest.
import { PdfDoc, type Page, type Rgb } from "../../lib/pdf";
import { dayLabel } from "./format";
import type { ReportFonts } from "./reportPdf";
import type { ReportView } from "./reportView";

const BG: Rgb = [242, 242, 247];
const SURFACE: Rgb = [255, 255, 255];
const LABEL: Rgb = [0, 0, 0];
const LABEL_2: Rgb = [138, 138, 142];
const LABEL_3: Rgb = [196, 196, 199];
const SEPARATOR: Rgb = [218, 218, 221];

const PAGE_W = 612;
const PAGE_H = 792;
const M = 40;
const W = PAGE_W - M * 2;
const TOP = 44;
const BOTTOM = PAGE_H - 52;
const RADIUS = 14;
const GAP = 12;
const SECTION_GAP = 22;

/** A note as short as a line under a ride can carry it. */
const shortNote = (note: string, max = 280) => {
  const flat = note.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + "…" : flat;
};

type Item = { label: string; sub?: string; detail?: string; indent?: boolean };

export function drawView(view: ReportView, fonts: ReportFonts, made = new Date(), brand = "FareLookup"): Uint8Array {
  const doc = new PdfDoc({ regular: fonts.regular, bold: fonts.bold }, PAGE_W, PAGE_H, brand + " " + view.title);
  let page: Page = doc.page();
  page.rect(0, 0, PAGE_W, PAGE_H, BG);
  let y = TOP;
  const fresh = () => {
    page = doc.page();
    page.rect(0, 0, PAGE_W, PAGE_H, BG);
    y = TOP;
  };
  const ensure = (height: number) => {
    if (y + height > BOTTOM) fresh();
  };
  const text = (value: string, x: number, top: number, size: number, options: { bold?: boolean; color?: Rgb; align?: "left" | "right" } = {}) =>
    page.text(value, x, top, { font: options.bold ? "bold" : "regular", size, color: options.color ?? LABEL, align: options.align });

  text(brand, M, y + 10, 10, { color: LABEL_2 });
  const titleLines = doc.lines(view.title, "bold", 24, W);
  titleLines.forEach((line, index) => text(line, M, y + 38 + index * 28, 24, { bold: true }));
  y += 58 + (titleLines.length - 1) * 28;

  // The figures, two to a row.
  const tile = (W - GAP) / 2;
  for (let i = 0; i < view.tiles.length; i += 2) {
    ensure(60);
    view.tiles.slice(i, i + 2).forEach((entry, index) => {
      const x = M + index * (tile + GAP);
      page.rect(x, y, tile, 60, SURFACE, RADIUS);
      text(entry.label, x + 16, y + 22, 9.5, { color: LABEL_2 });
      text(entry.value, x + 16, y + 46, 18, { bold: true });
    });
    y += 60 + GAP;
  }
  if (view.tiles.length) y += SECTION_GAP - GAP;

  // A row's name and the line under it, each on as many lines as they take beside the amount on the right.
  const lay = (item: Item) => {
    const left = M + (item.indent ? 32 : 16);
    const detailW = item.detail ? doc.width(item.detail, "regular", item.indent ? 10.5 : 12) : 0;
    const room = M + W - 16 - left - (detailW ? detailW + 14 : 0);
    const label = doc.lines(item.label, "regular", item.indent ? 10.5 : 12, room);
    const sub = item.sub ? doc.lines(item.sub, "regular", 9.5, room) : [];
    const height = 16 + label.length * (item.indent ? 13 : 15) + sub.length * 12;
    return { item, left, label, sub, height: Math.max(item.indent ? 30 : 36, height) };
  };
  const list = (header: string, items: Item[]) => {
    if (!items.length) return;
    const rows = items.map(lay);
    ensure(20 + (rows[0]?.height ?? 0));
    text(header.toUpperCase(), M + 16, y + 12, 9, { color: LABEL_2 });
    y += 20;
    let index = 0;
    while (index < rows.length) {
      let height = 0;
      let count = 0;
      while (index + count < rows.length && y + height + (rows[index + count]?.height ?? 0) <= BOTTOM) {
        height += rows[index + count]?.height ?? 0;
        count++;
      }
      if (!count) {
        fresh();
        continue;
      }
      page.rect(M, y, W, height, SURFACE, RADIUS);
      let at = y;
      rows.slice(index, index + count).forEach((row, n) => {
        if (n > 0) page.line(row.item.indent ? M + 32 : M + 16, at, M + W, at, SEPARATOR);
        const size = row.item.indent ? 10.5 : 12;
        const step = row.item.indent ? 13 : 15;
        const color = row.item.indent ? LABEL_2 : LABEL;
        let line = at + (row.sub.length ? 19 : row.height / 2 + 4);
        row.label.forEach(entry => { text(entry, row.left, line, size, { color }); line += step; });
        row.sub.forEach(entry => { text(entry, row.left, line + 1, 9.5, { color: LABEL_2 }); line += 12; });
        if (row.item.detail) text(row.item.detail, M + W - 16, at + row.height / 2 + 4, size, { color: LABEL_2, align: "right" });
        at += row.height;
      });
      y += height;
      index += count;
      if (index < rows.length) fresh();
    }
    y += SECTION_GAP;
  };

  list("Car", view.car.map(line => ({ label: line.label, detail: line.detail ?? undefined })));
  for (const group of view.days) {
    list(group.date ? dayLabel(group.date) : "Rides", group.rides.flatMap(ride => [
      { label: ride.title, sub: ride.facts.join(" · ") || undefined, detail: ride.fare ?? undefined },
      ...ride.lines.map(line => ({ label: line.label, detail: line.detail ?? undefined, indent: true })),
      ...(ride.notes ? [{ label: shortNote(ride.notes), indent: true }] : []),
    ]));
  }
  for (const section of view.sections) list(section.title, section.lines.map(line => ({ label: line.label, detail: line.detail ?? undefined })));

  const stamp = "Made " + new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(made);
  doc.pages.forEach((sheet, index) => {
    sheet.text(brand + " · " + stamp, M, PAGE_H - 26, { font: "regular", size: 8, color: LABEL_3 });
    if (doc.pages.length > 1) sheet.text(index + 1 + " of " + doc.pages.length, M + W, PAGE_H - 26, { font: "regular", size: 8, color: LABEL_3, align: "right" });
  });
  return doc.bytes();
}
