/* Link-preview image for shared fares: the price large, the route above it, set in Geist.
   Query: a = amount, r = route, x = extras line. Same address and parameters as before. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";

// Vercel runs this as CommonJS from the project root; vercel.json ships api/_fonts with it.
const font = (file: string) => readFile(join(process.cwd(), "api", "_fonts", file));
const fonts = Promise.all([font("Geist-Medium.ttf"), font("Geist-Bold.ttf")]);

type Node = { type: string; props: { style?: Record<string, string | number>; children?: Node | Node[] | string } };
const box = (style: Node["props"]["style"], children: Node["props"]["children"]): Node => ({ type: "div", props: { style, children } });

/** Shrinks the amount so "$1,050" and "$20-$24" both fit on one line. */
export function amountSize(text: string): number {
  return Math.max(80, Math.min(220, Math.floor(1000 / (Math.max(4, text.length) * 0.68))));
}

export async function renderPreview(query: URLSearchParams): Promise<Uint8Array> {
  const amount = (query.get("a") ?? "").slice(0, 24) || "Fare Lookup";
  const route = (query.get("r") ?? "").slice(0, 80);
  const extras = (query.get("x") ?? "").slice(0, 110);
  // Centred, because WhatsApp's small preview crops the middle square of the image.
  const card = box(
    // No padding on the root: Satori adds padding to a 100% width, which pushed everything right and down.
    { display: "flex", flexDirection: "column", alignItems: "center", width: "100%", height: "100%", background: "#f2f2f7", color: "#000", fontFamily: "Geist", textAlign: "center" },
    [
      box({ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexGrow: 1, marginTop: 40 }, [
        ...(route ? [box({ fontSize: 44, fontWeight: 500, color: "#6e6e73", lineHeight: 1.2 }, route)] : []),
        box({ fontSize: amountSize(amount), fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1, marginTop: 12 }, amount),
        ...(extras ? [box({ fontSize: 32, fontWeight: 500, color: "#6e6e73", marginTop: 24, lineHeight: 1.3 }, extras)] : []),
      ]),
      box({ fontSize: 26, fontWeight: 500, color: "#8e8e93", marginBottom: 48 }, "FareLookup · car service prices"),
    ],
  );
  const [medium, bold] = await fonts;
  const svg = await satori(card as unknown as Parameters<typeof satori>[0], {
    width: 1200,
    height: 630,
    fonts: [
      { name: "Geist", data: medium, weight: 500, style: "normal" },
      { name: "Geist", data: bold, weight: 700, style: "normal" },
    ],
  });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
}

export async function GET(request: Request): Promise<Response> {
  const png = await renderPreview(new URL(request.url).searchParams);
  return new Response(Uint8Array.from(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
}
