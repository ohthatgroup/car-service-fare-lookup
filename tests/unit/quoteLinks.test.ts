import { createRequire } from "node:module";
import { expect, test } from "vitest";

type Res = { body: string; setHeader: (key: string, value: string) => void; status: (code: number) => Res; send: (body: string) => Res; end: (body: string) => void };
type Handler = (req: { query: Record<string, string>; headers: Record<string, string> }, res: Res) => Promise<void>;
// The link-preview function the server runs for /q and /s/… links (CommonJS until it moves to TypeScript).
const quote = createRequire(import.meta.url)("../../api/quote.js") as Handler;

async function openLink(query: Record<string, string>) {
  const res: Res = { body: "", setHeader: () => undefined, status: () => res, send: body => ((res.body = body), res), end: body => void (res.body = body) };
  await quote({ query, headers: { host: "farelookup.vercel.app" } }, res);
  return res.body.replaceAll("&amp;", "&");
}

test("a route link with no price opens that quote, not the empty home screen", async () => {
  const page = await openLink({ f: "Borough Park", t: "JFK", trip: "round" });
  expect(page).toContain('url=https://farelookup.vercel.app/?f=Borough+Park&t=JFK&trip=round"');
});

test("a link with a price opens the fare card a rider sees", async () => {
  const page = await openLink({ f: "Borough Park", t: "JFK", a: "$145", trip: "round" });
  const fare = JSON.parse(decodeURIComponent(/url=https:\/\/farelookup\.vercel\.app\/#fare=([^"]+)"/.exec(page)?.[1] ?? "{}")) as unknown;
  expect(fare).toEqual({ from: "Borough Park", to: "JFK", amount: "$145", round: true });
  expect(page).toContain("<title>Borough Park → JFK — $145</title>");
});

test("a fare link whose save hasn't landed yet still opens the fare by its code, and isn't kept as missing", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("null", { status: 200 })) as typeof fetch;
  const headers: Record<string, string> = {};
  const res: Res = { body: "", setHeader: (key, value) => void (headers[key] = value), status: () => res, send: body => ((res.body = body), res), end: body => void (res.body = body) };
  try {
    await quote({ query: { code: "v" + "a".repeat(32) }, headers: { host: "farelookup.vercel.app" } }, res);
  } finally {
    globalThis.fetch = real;
  }
  const page = res.body.replaceAll("&amp;", "&");
  expect(page).toContain("url=https://farelookup.vercel.app/?view=shared&code=" + "a".repeat(32));
  expect(page).toContain("<title>Car Service Fare Lookup</title>");
  expect(headers["Cache-Control"]).toBe("no-store");
}, 10_000);

test("a bare /q link reads as the app, not an arrow", async () => {
  expect(await openLink({})).toContain("<title>Car Service Fare Lookup</title>");
});
