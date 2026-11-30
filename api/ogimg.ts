/* Link-preview image for shared fares: a white card on the app's blue, with the route, the price large and,
   when the fare has them, the driver's vehicle photo above and the extras below. Each link picks its own
   version. Query: code = a shared fare's code (read from the database); else a = amount, r = route,
   x = extras line, as before. No amount (or "Fare Lookup") is the app's own card. */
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

const BLUE = "#007aff";
const GRAY = "#6e6e73";
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
/** Shared lines that are the price itself, not something added to it. */
const NOT_EXTRAS = new Set(["Base fare", "Zone fare", "List price"]);

export type Preview = { route: string; amount: string; extras: string; photo: string | null };

type Node = { type: string; props: { style?: Record<string, string | number>; children?: Node | Node[] | string; [key: string]: unknown } };
const box = (style: Node["props"]["style"], children: Node["props"]["children"]): Node => ({ type: "div", props: { style, children } });

/** Shrinks the amount so "$1,050" and "$20-$24" both fit on one line. */
export function amountSize(text: string, max = 180): number {
  return Math.max(72, Math.min(max, Math.floor(1000 / (Math.max(4, text.length) * 0.68))));
}

/** What a shared fare shows: its route, amount, extras (round trip and add-ons) and vehicle photo. */
export function previewOfFare(fare: unknown): Preview | null {
  if (!fare || typeof fare !== "object") return null;
  const value = fare as Record<string, unknown>;
  const amount = typeof value.amount === "string" ? value.amount.slice(0, 24) : "";
  if (!amount) return null;
  const route = [value.from, value.to].filter((part): part is string => typeof part === "string" && !!part).join(" → ").slice(0, 80);
  const lines: unknown[] = Array.isArray(value.lines) ? value.lines : [];
  const added = lines
    .map(line => (line && typeof line === "object" ? (line as { label?: unknown }).label : null))
    .filter((label): label is string => typeof label === "string" && !!label && !NOT_EXTRAS.has(label));
  const extras = [...(value.round === true ? ["Round trip"] : []), ...added].join(" · ").slice(0, 110);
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
  return { route: (query.get("r") ?? "").slice(0, 80), amount, extras: (query.get("x") ?? "").slice(0, 110), photo: null };
}

const mark = (size: number, fare: string, lookup: string) =>
  box({ display: "flex", fontSize: size, fontWeight: 700, letterSpacing: "-0.03em" }, [box({ color: fare }, "Fare"), box({ color: lookup }, "Lookup")]);

/** The card: the car on top when there's a photo (WhatsApp's small preview crops the middle square, so it all stays centred). */
export function card(preview: Preview | null): Node {
  const page = { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", background: BLUE, fontFamily: "Geist", textAlign: "center" };
  const white = (height: number, children: Node[]) => box({ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 860, height, background: "#fff", borderRadius: 48, color: "#000", boxShadow: "0 24px 60px rgba(0,0,0,0.25)" }, children);
  const footer = (gap: number) => box({ display: "flex", marginTop: gap }, [mark(30, "#fff", "rgba(255,255,255,0.7)")]);
  if (!preview) {
    return box(page, [white(440, [mark(120, "#000", BLUE), box({ fontSize: 36, fontWeight: 500, color: GRAY, marginTop: 14 }, "Car service prices")])]);
  }
  const { route, amount, extras, photo } = preview;
  if (!photo) {
    return box(page, [
      white(440, [
        ...(route ? [box({ fontSize: 40, fontWeight: 500, color: GRAY, lineHeight: 1.2 }, route)] : []),
        box({ fontSize: amountSize(amount), fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1, marginTop: 10 }, amount),
        ...(extras ? [box({ fontSize: 30, fontWeight: 500, color: GRAY, marginTop: 20 }, extras)] : []),
      ]),
      footer(30),
    ]);
  }
  return box(page, [
    white(520, [
      { type: "img", props: { src: photo, width: 390, height: 243, style: { objectFit: "contain", borderRadius: 24, marginTop: -8, marginBottom: 6 } } },
      ...(route ? [box({ fontSize: 32, fontWeight: 500, color: GRAY }, route)] : []),
      box({ fontSize: amountSize(amount, 112), fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1, marginTop: 6 }, amount),
      ...(extras ? [box({ fontSize: 26, fontWeight: 500, color: GRAY, marginTop: 10 }, extras)] : []),
    ]),
    footer(20),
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
