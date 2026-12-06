/* Link-preview image for shared fares, on white: the route, the price large and the extras down the left, and the
   driver's vehicle photo large on the right when the fare has one (without it, the text is centred). Each link
   picks its own version. Query: code = a shared fare's code (read from the database); else a = amount,
   r = route, x = extras line, as before. No amount (or "Fare Lookup") is the app's own card. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

const SB = "https://axmamofelrnewhbtkwlu.supabase.co";
// The public (anon) key, as the app and api/quote.js use it.
const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";

// Vercel runs this as CommonJS from the project root; vercel.json ships api/_fonts with it.
const font = (file: string) => readFile(join(process.cwd(), "api", "_fonts", file));
const fonts = Promise.all([font("Geist-Medium.ttf"), font("Geist-Bold.ttf")]);

const TINT = "#007aff";
const INK = "#000";
const ROUTE = "#3a3a3c";
const QUIET = "#8e8e93";
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
/** Shared lines that are the price itself, not something added to it. */
const NOT_EXTRAS = new Set(["Base fare", "Zone fare", "List price"]);
/** Older links call the larger-vehicle option "Mini van"; it shows under today's name. */
const LABELS: Record<string, string> = { "Mini van": "Minivan / SUV (8 passenger)" };

export type Preview = { route: string; amount: string; extras: string; photo: string | null };

type Node = { type: string; props: { style?: Record<string, string | number>; children?: Node | Node[] | string; [key: string]: unknown } };
const box = (style: Node["props"]["style"], children: Node["props"]["children"]): Node => ({ type: "div", props: { style, children } });

/** Geist Bold figures run about 0.6em wide, commas and points about 0.3em. */
const ems = (text: string) => [...text].reduce((sum, ch) => sum + (",.".includes(ch) ? 0.3 : ch === "-" ? 0.42 : 0.6), 0) * 0.955;
/** The amount's size: as large as max, and small enough to fit width on one line. */
export function amountSize(text: string, width: number, max: number): number {
  return Math.max(72, Math.floor(Math.min(max, width / ems(text))));
}
/** A line of Geist Medium (about 0.53em a character) at up to max, smaller to keep it on one line, not below min. */
export function lineSize(text: string, width: number, max: number, min = 28): number {
  return Math.max(min, Math.min(max, Math.floor(width / (Math.max(1, text.length) * 0.53))));
}

/** What a shared fare shows: its route, amount, extras (round trip and add-ons) and vehicle photo. */
export function previewOfFare(fare: unknown): Preview | null {
  if (!fare || typeof fare !== "object") return null;
  const value = fare as Record<string, unknown>;
  const amount = typeof value.amount === "string" ? value.amount.slice(0, 24) : "";
  if (!amount) return null;
  const route = [value.from, value.to].filter((part): part is string => typeof part === "string" && !!part).join(" → ").slice(0, 160);
  const lines: unknown[] = Array.isArray(value.lines) ? value.lines : [];
  const added = lines
    .map(line => (line && typeof line === "object" ? (line as { label?: unknown }).label : null))
    .filter((label): label is string => typeof label === "string" && !!label && !NOT_EXTRAS.has(label))
    .map(label => LABELS[label] ?? label);
  const extras = [...(value.round === true ? ["Round trip"] : []), ...added].join(" · ").slice(0, 200);
  const vehicle = value.vehicle && typeof value.vehicle === "object" ? (value.vehicle as { photo?: unknown }).photo : null;
  return { route, amount, extras, photo: typeof vehicle === "string" && PHOTO.test(vehicle) ? vehicle : null };
}

async function sharedFare(code: string): Promise<Preview | null> {
  try {
    const response = await fetch(SB + "/rest/v1/rpc/fl_get_public_fare?p_code=" + encodeURIComponent(code), {
      headers: { apikey: KEY, Authorization: "Bearer " + KEY },
    });
    return response.ok ? previewOfFare(await response.json()) : null;
  } catch {
    return null;
  }
}

/** The fare a link's preview shows: the shared fare by its code, else the route and amount in the query. */
export async function previewFor(query: URLSearchParams): Promise<Preview | null> {
  const code = query.get("code") ?? "";
  if (/^[a-f0-9]{32}$/.test(code)) {
    const shared = await sharedFare(code);
    if (shared) return shared;
  }
  const amount = (query.get("a") ?? "").slice(0, 24);
  if (!amount || amount === "Fare Lookup") return null;
  return { route: (query.get("r") ?? "").slice(0, 160), amount, extras: (query.get("x") ?? "").slice(0, 200), photo: null };
}

const mark = (size: number) =>
  box({ display: "flex", fontSize: size, fontWeight: 700, letterSpacing: "-0.03em" }, [box({ color: INK }, "Fare"), box({ color: TINT }, "Lookup")]);

/**
 * The card: the app's name small in the corner, the route over the price, the price largest, the extras quiet under
 * it. With a vehicle photo the text runs down the left and the car sits large on the right; without one it is centred.
 */
export function card(preview: Preview | null): Node {
  const page = (children: Node[]) => box({ display: "flex", position: "relative", width: "100%", height: "100%", background: "#fff", fontFamily: "Geist" }, children);
  const corner = box({ display: "flex", position: "absolute", left: 72, top: 56 }, [mark(34)]);
  if (!preview) {
    return page([
      box({ display: "flex", position: "absolute", left: 0, top: 0, width: 1200, height: 630, flexDirection: "column", alignItems: "center", justifyContent: "center" }, [
        mark(130),
        box({ fontSize: 40, fontWeight: 500, color: ROUTE, marginTop: 18 }, "Car service prices"),
      ]),
    ]);
  }
  const { route, amount, extras, photo } = preview;
  if (!photo) {
    return page([
      corner,
      box({ display: "flex", position: "absolute", left: 60, top: 0, width: 1080, height: 630, flexDirection: "column", alignItems: "center", justifyContent: "center", paddingTop: 20, textAlign: "center" }, [
        ...(route ? [box({ fontSize: lineSize(route, 1000, 44), fontWeight: 500, color: ROUTE, lineHeight: 1.2 }, route)] : []),
        box({ fontSize: amountSize(amount, 1000, 250), fontWeight: 700, letterSpacing: "-0.045em", lineHeight: 1, color: INK, marginTop: 8 }, amount),
        ...(extras ? [box({ fontSize: lineSize(extras, 1000, 32, 26), fontWeight: 500, color: QUIET, marginTop: 18, lineHeight: 1.3 }, extras)] : []),
      ]),
    ]);
  }
  return page([
    // The photo goes first, so text that reaches it is drawn over it.
    { type: "img", props: { src: photo, width: 760, height: 474, style: { position: "absolute", left: 500, top: 160, objectFit: "contain", borderRadius: 28 } } },
    corner,
    box({ display: "flex", position: "absolute", left: 72, top: 0, width: 520, height: 630, flexDirection: "column", justifyContent: "center", paddingTop: 30 }, [
      // A route past two lines beside the photo sets a little smaller, so it stays clear of the name in the corner.
      ...(route ? [box({ fontSize: lineSize(route, 520, 40, route.length > 80 ? 24 : 28), fontWeight: 500, color: ROUTE, lineHeight: 1.2 }, route)] : []),
      box({ fontSize: amountSize(amount, 500, 230), fontWeight: 700, letterSpacing: "-0.045em", lineHeight: 1, color: INK, marginTop: 6, marginLeft: -8 }, amount),
      ...(extras ? [box({ fontSize: lineSize(extras, 1000, 30, 24), fontWeight: 500, color: QUIET, marginTop: 16, maxWidth: 500, lineHeight: 1.3 }, extras)] : []),
    ]),
  ]);
}

export async function renderCard(preview: Preview | null): Promise<Uint8Array> {
  const [medium, bold] = await fonts;
  const svg = await satori(card(preview) as unknown as Parameters<typeof satori>[0], {
    width: 1200,
    height: 630,
    fonts: [
      { name: "Geist", data: medium, weight: 500, style: "normal" },
      { name: "Geist", data: bold, weight: 700, style: "normal" },
    ],
  });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
}

export async function renderPreview(query: URLSearchParams): Promise<Uint8Array> {
  return renderCard(await previewFor(query));
}

export async function GET(request: Request): Promise<Response> {
  const png = await renderPreview(new URL(request.url).searchParams);
  return new Response(Uint8Array.from(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
}
