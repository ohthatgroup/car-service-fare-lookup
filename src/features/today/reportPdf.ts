// The report as a PDF laid out like the Today screen: the take-home card with where the fares went, time against the
// plan, money still to collect, then the jobs and costs as grouped lists. Loaded only when a report is made.
import { geistBold, geistMedium } from "../../lib/fonts";
import { money } from "../../lib/money";
import { embedFont, PdfDoc, type EmbeddedFont, type Page, type Rgb } from "../../lib/pdf";
import { hoursLabel } from "../../lib/time";
import { parseTtf } from "../../lib/ttf";
import { dayLabel } from "./format";
import type { Report } from "./report";
import { rideFacts, shortNote } from "./reportRide";

export type ReportFonts = { regular: EmbeddedFont; bold: EmbeddedFont };

/** The fonts the PDF is set in, fetched and ready to embed. */
export async function loadFonts(): Promise<ReportFonts> {
  const read = async (url: string, name: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("No signal. Try again.");
    return embedFont(parseTtf(new Uint8Array(await response.arrayBuffer()), name));
  };
  const [regular, heavy] = await Promise.all([read(geistMedium, "Geist-Medium"), read(geistBold, "Geist-Bold")]);
  return { regular, bold: heavy };
}

// The app's light colors, each already laid over white where the app uses transparency.
const BG: Rgb = [242, 242, 247];
const SURFACE: Rgb = [255, 255, 255];
const LABEL: Rgb = [0, 0, 0];
const LABEL_2: Rgb = [138, 138, 142];
const LABEL_3: Rgb = [196, 196, 199];
const SEPARATOR: Rgb = [218, 218, 221];
const FILL: Rgb = [239, 239, 240];
const TINT: Rgb = [0, 122, 255];
const GREEN: Rgb = [52, 199, 89];
const INDIGO: Rgb = [88, 86, 214];
const ORANGE: Rgb = [255, 149, 0];
const ORANGE_WASH: Rgb = [255, 244, 230];

const PAGE_W = 612;
const PAGE_H = 792;
const M = 40;
const W = PAGE_W - M * 2;
const TOP = 44;
const BOTTOM = PAGE_H - 52;
const RADIUS = 14;
const GAP = 12;
const SECTION_GAP = 26;

const round = (n: number) => Math.round(n * 100) / 100;
const minus = (n: number) => "−" + money(round(n));

type Row = { label: string; subtitle?: string; due?: string; detail?: string; detailColor?: Rgb };

/** Draws the report. `made` is when, for the footer. */
export function drawReport(report: Report, fonts: ReportFonts, made = new Date(), brand = "FareLookup"): Uint8Array {
  const doc = new PdfDoc({ regular: fonts.regular, bold: fonts.bold }, PAGE_W, PAGE_H, brand + " " + report.title);
  let page: Page = doc.page();
  let y = TOP;
  const fresh = () => {
    page = doc.page();
    page.rect(0, 0, PAGE_W, PAGE_H, BG);
    y = TOP;
  };
  page.rect(0, 0, PAGE_W, PAGE_H, BG);
  const ensure = (height: number) => {
    if (y + height > BOTTOM) fresh();
  };
  const text = (value: string, x: number, top: number, size: number, options: { bold?: boolean; color?: Rgb; align?: "left" | "right" | "center" } = {}) =>
    page.text(value, x, top, { font: options.bold ? "bold" : "regular", size, color: options.color ?? LABEL, align: options.align });

  // The title, as the large title on Today, on as many lines as it takes.
  text(brand, M, y + 10, 10, { color: LABEL_2 });
  const titleLines = doc.lines(report.title, "bold", 26, W);
  titleLines.forEach((line, index) => text(line, M, y + 40 + index * 30, 26, { bold: true }));
  y += 60 + (titleLines.length - 1) * 30;

  // The result, then where the fares went.
  const pills = report.flags.map(flag => ({ flag, width: doc.width(flag, "regular", 9) + 18 }));
  const pillRows: (typeof pills)[] = [];
  for (const pill of pills) {
    const row = pillRows[pillRows.length - 1];
    const used = row ? row.reduce((total, entry) => total + entry.width + 6, 0) : Infinity;
    if (row && used + pill.width <= W - 40) row.push(pill);
    else pillRows.push([pill]);
  }
  const flagsHeight = pillRows.length ? pillRows.length * 24 + 4 : 0;
  const { shows } = report;
  // Without costs the card is the fares alone, with no take-home and nothing on where they went.
  if (!shows.costs && shows.fares) {
    ensure(94);
    page.rect(M, y, W, 94, SURFACE, RADIUS);
    text("Fares", M + 20, y + 30, 11, { color: LABEL_2 });
    text(money(round(report.gross)), M + 20, y + 72, 40, { bold: true });
    y += 94 + GAP;
  }
  const cardHeight = 20 + 16 + 42 + flagsHeight + 18 + 8 + 16 + 30 + 14;
  if (shows.costs) {
    ensure(cardHeight);
    page.rect(M, y, W, cardHeight, SURFACE, RADIUS);
    let at = y + 20;
    text(report.estimated ? "Estimated take-home" : "Take-home", M + 20, at + 10, 11, { color: LABEL_2 });
    at += 16;
    const amount = money(round(report.takeHome));
    text(amount, M + 20, at + 36, 40, { bold: true });
    if (shows.fares) text("of " + money(round(report.gross)), M + 20 + doc.width(amount, "bold", 40) + 10, at + 36, 12, { color: LABEL_2 });
    at += 42;
    for (const row of pillRows) {
      let x = M + 20;
      for (const pill of row) {
        page.rect(x, at + 6, pill.width, 18, FILL, 9);
        text(pill.flag, x + 9, at + 18.5, 9, { color: LABEL_2 });
        x += pill.width + 6;
      }
      at += 24;
    }
    if (pillRows.length) at += 4;
    at += 18;
    const parts = [
      { label: "Kept", value: money(round(report.takeHome)), share: Math.max(0, report.takeHome), color: GREEN },
      { label: "Car", value: minus(report.car), share: Math.max(0, report.car), color: INDIGO },
      { label: "Gas, tolls", value: minus(report.costs), share: Math.max(0, report.costs), color: ORANGE },
    ];
    const total = parts.reduce((sum, part) => sum + part.share, 0);
    const barW = W - 40;
    page.rect(M + 20, at, barW, 8, FILL, 4);
    if (total > 0) {
      const shown = parts.filter(part => part.share > 0);
      const space = barW - (shown.length - 1) * 2;
      let x = M + 20;
      shown.forEach(part => {
        const width = (part.share / total) * space;
        page.rect(x, at, width, 8, part.color, Math.min(4, width / 2));
        x += width + 2;
      });
    }
    at += 8 + 16;
    const column = barW / 3;
    parts.forEach((part, index) => {
      const x = M + 20 + index * column;
      page.circle(x + 3.5, at - 3.5, 3.5, part.color);
      text(part.label, x + 11, at, 9.5, { color: LABEL_2 });
      text(part.value, x, at + 18, 13, { bold: true });
    });
    y += cardHeight + GAP;
  }

  // Time against the plan, as the ring on Today; per hour only with take-home.
  if (shows.times) {
    ensure(78);
    page.rect(M, y, W, 78, SURFACE, RADIUS);
    const ring = { x: M + 20 + 25, y: y + 39, r: 22 };
    page.arc(ring.x, ring.y, ring.r, 1, FILL, 6);
    if (report.planned) page.arc(ring.x, ring.y, ring.r, report.hours / report.planned, TINT, 6);
    const half = (W - 90) / 2;
    const worked = M + 90;
    text("Worked", worked, y + 26, 9.5, { color: LABEL_2 });
    text(hoursLabel(report.hours), worked, y + 46, 16, { bold: true });
    if (report.planned) text("of " + hoursLabel(report.planned), worked, y + 62, 9.5, { color: LABEL_2 });
    if (shows.costs) {
      text("Per hour", worked + half, y + 26, 9.5, { color: LABEL_2 });
      text(report.hours > 0 ? money(round(report.takeHome / report.hours)) : "—", worked + half, y + 46, 16, { bold: true });
    }
    y += 78 + (report.receipts || report.rental ? GAP : SECTION_GAP);
  } else if (shows.costs || shows.fares) {
    y += SECTION_GAP - GAP;
  }

  if (report.receipts) {
    ensure(52);
    page.rect(M, y, W, 52, SURFACE, RADIUS);
    text("Gas receipts", M + 16, y + 22, 12);
    text("Aximote " + money(round(report.receipts.aximote)), M + 16, y + 38, 9.5, { color: LABEL_2 });
    text(money(round(report.receipts.amount)), M + W - 16, y + 30, 12, { color: LABEL_2, align: "right" });
    y += 52 + (report.rental ? GAP : SECTION_GAP);
  }

  if (report.rental) {
    const rental = report.rental;
    const nameLines = doc.lines(rental.name, "regular", 9.5, W - 40);
    const extra = (nameLines.length - 1) * 12;
    ensure(100 + extra);
    page.rect(M, y, W, 100 + extra, SURFACE, RADIUS);
    nameLines.forEach((line, index) => text(line, M + 20, y + 22 + index * 12, 9.5, { color: LABEL_2 }));
    y += extra;
    text(rental.byDay ? "Car so far" : "Recovered", M + 20, y + 40, 9.5, { color: LABEL_2 });
    const recovered = money(round(rental.recovered));
    text(recovered, M + 20, y + 64, 22, { bold: true });
    text("of " + money(round(rental.total)), M + 20 + doc.width(recovered, "bold", 22) + 6, y + 64, 11, { color: LABEL_2 });
    text(rental.byDay ? "Car per day" : "Car per hour", M + W - 20, y + 40, 9.5, { color: LABEL_2, align: "right" });
    text(money(rental.rate), M + W - 20, y + 62, 15, { bold: true, align: "right" });
    page.rect(M + 20, y + 74, W - 40, 6, FILL, 3);
    const share = rental.total > 0 ? Math.min(1, rental.recovered / rental.total) : 0;
    if (share > 0) page.rect(M + 20, y + 74, (W - 40) * share, 6, INDIGO, 3);
    text("Paid " + money(round(rental.paid)), M + 20, y + 93, 9.5, { color: LABEL_2 });
    y += 100 + SECTION_GAP;
  }

  // A row's name and the line under it, each on as many lines as they take beside the amount on the right.
  type Laid = { row: Row; label: string[]; subtitle: string[]; dueOwn: boolean; height: number };
  const lay = (row: Row): Laid => {
    const detailW = row.detail ? doc.width(row.detail, "regular", 12) : 0;
    const room = W - 32 - (detailW ? detailW + 14 : 0);
    const label = doc.lines(row.label, "regular", 12, room);
    const subtitle = row.subtitle ? doc.lines(row.subtitle, "regular", 9.5, room) : [];
    const last = subtitle[subtitle.length - 1] ?? "";
    // The amount due follows the line under the name, or goes on a line of its own when it doesn't fit there.
    const dueOwn = !!row.due && !!row.subtitle && doc.width(last + " · " + row.due, "regular", 9.5) > room;
    const under = subtitle.length + (dueOwn ? 1 : 0);
    const height = under ? 44 + (label.length - 1) * 15 + (under - 1) * 12 : 36 + (label.length - 1) * 15;
    return { row, label, subtitle, dueOwn, height };
  };

  // A row taller than a page goes on in the rows after it, a page of lines at a time: the amount stays with the
  // first piece and the amount due with the last, so every word is printed and each page has room for a piece.
  const ROOM = BOTTOM - TOP - 54;
  const pieces = (laid: Laid): Laid[] => {
    if (laid.height <= ROOM) return [laid];
    const { row } = laid;
    const out: Laid[] = [];
    const names = Math.max(1, Math.floor((ROOM - 36) / 15) + 1);
    for (let i = 0; i < laid.label.length; i += names) {
      const label = laid.label.slice(i, i + names);
      out.push({ row: { label: "", detail: i ? undefined : row.detail, detailColor: row.detailColor }, label, subtitle: [], dueOwn: false, height: 36 + (label.length - 1) * 15 });
    }
    const under = [...laid.subtitle, ...(laid.dueOwn && row.due ? [row.due] : [])];
    const lines = Math.max(1, Math.floor((ROOM - 32) / 12) + 1);
    for (let i = 0; i < under.length; i += lines) {
      const part = under.slice(i, i + lines);
      const end = i + lines >= under.length;
      // The amount due goes in orange after the last line, or as that line when it has one of its own.
      const own = end && laid.dueOwn && !!row.due;
      out.push({ row: { label: "", subtitle: part.join(" "), due: end ? row.due : undefined }, label: [], subtitle: own ? part.slice(0, -1) : part, dueOwn: own, height: 32 + (part.length - 1) * 12 });
    }
    return out;
  };

  // A grouped list, carried on to the next page as it runs long; `head` is a tinted first row, as To collect has.
  const list = (header: string | null, given: Row[], head?: { label: string; value: string }) => {
    if (!given.length) return;
    const rows = given.map(lay).flatMap(pieces);
    const rowHeight = (row: Laid) => row.height;
    const headH = head ? 34 : 0;
    ensure((header ? 20 : 0) + headH + rowHeight(rows[0] as Laid));
    if (header) {
      text(header.toUpperCase(), M + 16, y + 12, 9, { color: LABEL_2 });
      y += 20;
    }
    let index = 0;
    let first = true;
    while (index < rows.length) {
      let height = first ? headH : 0;
      let count = 0;
      while (index + count < rows.length && y + height + rowHeight(rows[index + count] as Laid) <= BOTTOM) {
        height += rowHeight(rows[index + count] as Laid);
        count++;
      }
      // A list starts on the next page rather than leave one row behind, unless it has only one. A fresh page
      // (or one with only this list's header on it) always takes the next row, so the list goes on to its end.
      const atTop = y <= TOP + (first && header ? 20 : 0);
      if (!count && atTop) {
        height += rowHeight(rows[index] as Laid);
        count = 1;
      } else if (!count || (count === 1 && rows.length - index > 1 && !atTop)) {
        fresh();
        continue;
      }
      page.rect(M, y, W, height, SURFACE, RADIUS);
      let at = y;
      if (first && head) {
        page.rect(M, at, W, headH, ORANGE_WASH, RADIUS);
        page.rect(M, at + RADIUS, W, headH - RADIUS, ORANGE_WASH);
        text(head.label, M + 16, at + 22, 11, { bold: true, color: ORANGE });
        text(head.value, M + W - 16, at + 22, 13, { bold: true, color: ORANGE, align: "right" });
        at += headH;
        page.line(M, at, M + W, at, SEPARATOR);
      }
      rows.slice(index, index + count).forEach(({ row, label, subtitle, dueOwn, height: h }, n) => {
        if (n > 0) page.line(M + 16, at, M + W, at, SEPARATOR);
        const first = at + (row.subtitle ? 19 : 22);
        label.forEach((line, i) => text(line, M + 16, first + i * 15, 12));
        if (row.subtitle) {
          const under = at + 34 + (label.length - 1) * 15;
          subtitle.forEach((line, i) => text(line, M + 16, under + i * 12, 9.5, { color: LABEL_2 }));
          const last = subtitle[subtitle.length - 1] ?? "";
          if (row.due && dueOwn) text(row.due, M + 16, under + subtitle.length * 12, 9.5, { color: ORANGE });
          else if (row.due) text(" · " + row.due, M + 16 + doc.width(last, "regular", 9.5), under + (subtitle.length - 1) * 12, 9.5, { color: ORANGE });
        }
        if (row.detail) text(row.detail, M + W - 16, at + h / 2 + 4, 12, { color: row.detailColor ?? LABEL_2, align: "right" });
        at += h;
      });
      y += height;
      index += count;
      first = false;
      if (index < rows.length) fresh();
    }
    y += SECTION_GAP;
  };

  if (report.collect.length) {
    const due = report.collect.reduce((sum, entry) => sum + entry.due, 0);
    list(null, report.collect.map(entry => ({ label: entry.route, subtitle: dayLabel(entry.date), detail: money(entry.due) })), { label: "To collect", value: money(round(due)) });
  }

  if (report.money) {
    ensure(62);
    const tile = (W - GAP) / 2;
    [["Paid", report.money.paid], ["Cash received", report.money.cash]].forEach(([label, value], index) => {
      const x = M + index * (tile + GAP);
      page.rect(x, y, tile, 62, SURFACE, RADIUS);
      text(String(label), x + 16, y + 22, 9.5, { color: LABEL_2 });
      text(money(round(Number(value))), x + 16, y + 48, 20, { bold: true });
    });
    y += 62 + SECTION_GAP;
  }

  if (report.jobs.length) {
    list(report.jobs.length === 1 ? "1 job" : report.jobs.length + " jobs", report.jobs.map(job => {
      const due = job.due > 0 ? "Due " + money(job.due) : undefined;
      const under = [report.single ? null : dayLabel(job.date), ...rideFacts(job, shows), job.notes ? shortNote(job.notes) : null].filter(Boolean).join(" · ");
      return {
        label: job.route,
        // A due amount follows the line under the name, or is that line when there's nothing else to say.
        subtitle: under || due,
        due: under ? due : undefined,
        detail: shows.fares ? (job.fare != null ? money(job.fare) : "No fare") : undefined,
      };
    }));
  } else {
    list("Jobs", [{ label: "No jobs" }]);
  }

  if (report.costLines.length) {
    list("Costs", report.costLines.map(cost => ({ label: cost.label, subtitle: cost.detail ?? undefined, detail: money(round(cost.amount)) })));
  }

  // Each page's footer: when it was made, and the page of how many.
  const stamp = "Made " + new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(made);
  doc.pages.forEach((sheet, index) => {
    sheet.text(brand + " · " + stamp, M, PAGE_H - 26, { font: "regular", size: 8, color: LABEL_3 });
    if (doc.pages.length > 1) sheet.text(index + 1 + " of " + doc.pages.length, M + W, PAGE_H - 26, { font: "regular", size: 8, color: LABEL_3, align: "right" });
  });
  return doc.bytes();
}
