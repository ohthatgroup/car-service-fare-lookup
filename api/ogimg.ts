/* Link-preview image for shared fares: the price large, the route above it, set in Geist.
   Query: a = amount, r = route, x = extras line. Same address and parameters as before. */
import { ImageResponse } from "@vercel/og";

export const config = { runtime: "edge" };

const bold = fetch(new URL("./_fonts/Geist-Bold.ttf", import.meta.url)).then(res => res.arrayBuffer());
const medium = fetch(new URL("./_fonts/Geist-Medium.ttf", import.meta.url)).then(res => res.arrayBuffer());

type Node = { type: string; props: { style?: Record<string, string | number>; children?: Node | Node[] | string } };
const box = (style: Node["props"]["style"], children: Node["props"]["children"]): Node => ({ type: "div", props: { style, children } });

/** Shrinks the amount so "$1,050" and "$20-$24" both fit on one line. */
function amountSize(text: string): number {
  return Math.max(96, Math.min(220, Math.floor(1900 / Math.max(4, text.length))));
}

export default async function handler(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const amount = (query.get("a") ?? "").slice(0, 24) || "Fare Lookup";
  const route = (query.get("r") ?? "").slice(0, 80);
  const extras = (query.get("x") ?? "").slice(0, 110);

  const card = box(
    { display: "flex", flexDirection: "column", justifyContent: "center", width: "100%", height: "100%", padding: "72px 88px", background: "#f2f2f7", color: "#000", fontFamily: "Geist" },
    [
      ...(route ? [box({ fontSize: 44, fontWeight: 500, color: "#6e6e73", lineHeight: 1.2 }, route)] : []),
      box({ fontSize: amountSize(amount), fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1, marginTop: 16 }, amount),
      ...(extras ? [box({ fontSize: 32, fontWeight: 500, color: "#6e6e73", marginTop: 28, lineHeight: 1.3 }, extras)] : []),
      box({ position: "absolute", left: 88, bottom: 56, fontSize: 28, fontWeight: 500, color: "#8e8e93" }, "FareLookup · car service prices"),
    ],
  );

  return new ImageResponse(card as unknown as ConstructorParameters<typeof ImageResponse>[0], {
    width: 1200,
    height: 630,
    fonts: [
      { name: "Geist", data: await medium, weight: 500, style: "normal" },
      { name: "Geist", data: await bold, weight: 700, style: "normal" },
    ],
    headers: { "Cache-Control": "public, max-age=86400" },
  });
}
