import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const handler = require("../../api/aximote.js") as (req: unknown, res: unknown) => Promise<unknown>;
const OWNER = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
const DRIVER = "0b6d1f3e-2c4a-4e8b-9f10-7a5c3d2e1b0a";

/** The answers of Supabase and Aximote, by address, with every call kept. */
function network(user: string, saved: string | null, aximoteOk = true) {
  const calls: { url: string; method: string; auth: string | null; body: string | null }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const headers = init.headers ?? {};
    calls.push({ url, method: init.method ?? "GET", auth: headers.Authorization ?? headers.authorization ?? null, body: init.body ?? null });
    if (url.endsWith("/auth/v1/user")) return Response.json({ id: user });
    if (url.includes("/rest/v1/fl2_aximote_keys")) return init.method ? new Response(null, { status: 201 }) : Response.json(saved ? [{ api_key: saved }] : []);
    if (url.includes("api.aximote.com")) {
      if (!aximoteOk) return new Response(null, { status: 401 });
      return url.endsWith("/vehicles") ? Response.json([{ id: "v1" }]) : Response.json({ items: [], nextCursor: null });
    }
    throw new Error("unexpected " + url);
  });
  return calls;
}

function call(method: string, query: Record<string, string> = {}, body?: unknown) {
  let status = 0;
  let json: unknown = null;
  const res = {
    setHeader: () => undefined,
    status(code: number) { status = code; return res; },
    json(value: unknown) { json = value; return res; },
    end() { return res; },
    send() { return res; },
  };
  return handler({ method, query, body, headers: { authorization: "Bearer driver-token" } }, res).then(() => ({ status, json }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Aximote proxy", () => {
  it("uses the deployment's key for the owner until they save their own", async () => {
    vi.stubEnv("aximote_key", "owner-key-from-deployment");
    const calls = network(OWNER, null);
    expect(await call("GET", { status: "1" })).toEqual({ status: 200, json: { connected: true, saved: false } });
    await call("GET");
    expect(calls.filter(c => c.url.includes("aximote.com")).every(c => c.auth === "Bearer owner-key-from-deployment")).toBe(true);
  });

  it("uses the owner's saved key over the deployment's", async () => {
    vi.stubEnv("aximote_key", "owner-key-from-deployment");
    const calls = network(OWNER, "owner-saved-key-0123456789");
    expect(await call("GET", { status: "1" })).toEqual({ status: 200, json: { connected: true, saved: true } });
    expect((await call("GET")).status).toBe(200);
    const aximote = calls.filter(c => c.url.includes("aximote.com"));
    expect(aximote.length).toBeGreaterThan(0);
    expect(aximote.every(c => c.auth === "Bearer owner-saved-key-0123456789")).toBe(true);
  });

  it("uses another driver's own key, read as them, and never the deployment's", async () => {
    vi.stubEnv("aximote_key", "owner-key-from-deployment");
    const calls = network(DRIVER, "driver-key-0123456789abcdef");
    expect((await call("GET")).status).toBe(200);
    expect(calls.find(c => c.url.includes("fl2_aximote_keys"))?.auth).toBe("Bearer driver-token");
    expect(calls.filter(c => c.url.includes("aximote.com")).every(c => c.auth === "Bearer driver-key-0123456789abcdef")).toBe(true);
  });

  it("asks a driver with no key to connect one", async () => {
    vi.stubEnv("aximote_key", "owner-key-from-deployment");
    network(DRIVER, null);
    expect(await call("GET", { status: "1" })).toEqual({ status: 200, json: { connected: false, saved: false } });
    expect(await call("GET")).toEqual({ status: 404, json: { error: "Connect Aximote in Settings." } });
  });

  it("keeps a key only once Aximote accepts it, in the driver's own row", async () => {
    let calls = network(DRIVER, null, false);
    expect(await call("POST", {}, { apiKey: "wrong-key-0123456789abcdef" })).toEqual({ status: 400, json: { error: "Aximote didn’t accept that key." } });
    expect(calls.some(c => c.url.includes("fl2_aximote_keys"))).toBe(false);
    expect((await call("POST", {}, { apiKey: "short" })).status).toBe(400);

    calls = network(DRIVER, null);
    expect(await call("POST", {}, { apiKey: "good-key-0123456789abcdef" })).toEqual({ status: 200, json: { connected: true } });
    const write = calls.find(c => c.url.includes("fl2_aximote_keys") && c.method === "POST");
    expect(write?.auth).toBe("Bearer driver-token");
    expect(JSON.parse(write?.body ?? "{}")).toEqual({ user_id: DRIVER, api_key: "good-key-0123456789abcdef" });
  });

  it("disconnects by removing the driver's own row", async () => {
    const calls = network(DRIVER, "driver-key-0123456789abcdef");
    expect(await call("DELETE")).toEqual({ status: 200, json: { connected: false } });
    const removal = calls.find(c => c.method === "DELETE");
    expect(removal?.url).toContain("user_id=eq." + DRIVER);
    expect(removal?.auth).toBe("Bearer driver-token");
  });
});
