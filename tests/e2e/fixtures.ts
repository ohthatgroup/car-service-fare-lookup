import { expect, test as base, type Locator, type Page, type Route } from "@playwright/test";
import catalog from "../fixtures/catalog.json";

/** One price worked out by the formula, beside the sheet's (kept out of catalog.json, which the parity tests share). */
const fares = [
  ...catalog.fares,
  { id: 16, from_place: "Monroe", category: "Brooklyn", to_place: "Greenpoint", price: "$290.00", round_trip: "$435.00", note: null, origin: "formula", miles: 92, minutes: 100, tolls: 14.79 },
];

/**
 * Answers the app's database calls from the fixture catalog. Fares shared during the test are kept in
 * `saved`, keyed by code, and the shared-fare lookup reads them back.
 */
export async function mockDatabase(page: Page, saved = new Map<string, unknown>(), ledger: Ledger | null = null) {
  await page.route("**/api/report?**", async route => {
    const code = new URL(route.request().url()).searchParams.get("code");
    const row = ledger?.tables.fl2_report_shares?.find(share => (share as { code?: string }).code === code) as { snapshot?: unknown } | undefined;
    await route.fulfill({ json: row?.snapshot ?? null });
  });
  // No maps key in tests: routes the sheet doesn't list get no calculated price unless a test answers this itself.
  await page.route("**/functions/v1/directions", route => route.fulfill({ status: 503, json: { error: "no maps key" } }));
  // No address suggestions unless a test answers this itself.
  await page.route("**/functions/v1/places", route => route.fulfill({ json: { suggestions: [] } }));
  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const table = path.split("/").pop() ?? "";
    if (ledger && request.method() === "GET" && table in ledger.tables) {
      let rows = ledger.tables[table] ?? [];
      const keys = new URL(request.url()).searchParams.get("source_key");
      if (keys?.startsWith("in.(")) {
        const wanted = keys.slice(4, -1).split(",").map(key => key.replace(/^"|"$/g, ""));
        rows = rows.filter(row => wanted.includes(String((row as { source_key?: string }).source_key)));
      }
      const single = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
      await route.fulfill({ json: single ? (rows[0] ?? null) : rows });
      return;
    }
    const writable = table.startsWith("fl2_") || table === "calc_configs";
    // PostgREST filters like id=eq.x pick the rows an update or delete touches. Columns a fixture row leaves out don't filter.
    const matches = (row: unknown) => [...new URL(request.url()).searchParams].every(([key, value]) =>
      !value.startsWith("eq.") || !(key in (row as object)) || String((row as Record<string, unknown>)[key]) === value.slice(3));
    if (ledger && request.method() === "DELETE" && writable) {
      if (ledger.offline) {
        await route.abort("internetdisconnected");
        return;
      }
      ledger.writes.push({ table, row: Object.fromEntries(new URL(request.url()).searchParams), method: "DELETE" });
      ledger.tables[table] = (ledger.tables[table] ?? []).filter(row => !matches(row));
      await route.fulfill({ status: 204, body: "" });
      return;
    }
    if (ledger && (request.method() === "POST" || request.method() === "PATCH") && writable) {
      if (ledger.offline) {
        await route.abort("internetdisconnected");
        return;
      }
      const body = request.postDataJSON() as unknown;
      ledger.writes.push({ table, row: body, method: request.method() });
      let rows = Array.isArray(body) ? body : [body];
      // An upsert that ignores duplicates leaves out rows the table already has on its unique key, as the database does.
      const conflict = new URL(request.url()).searchParams.get("on_conflict");
      if (conflict && (request.headers()["prefer"] ?? "").includes("resolution=ignore-duplicates")) {
        // Fixture rows leave out user_id, so it's the one key column a stored row may lack and still match.
        const columns = conflict.split(",");
        const stored = (ledger.tables[table] ?? []) as Record<string, unknown>[];
        const same = (old: Record<string, unknown>, row: Record<string, unknown>) => columns.every(column =>
          column in old ? String(old[column]) === String(row[column]) : column === "user_id");
        rows = rows.filter(row => !stored.some(old => same(old, row as Record<string, unknown>)));
      }
      let answer: unknown[] = [];
      if (table === "fl2_save_actuals") {
        // The job takes its drives and working time, as the database function does.
        const call = body as { p_job: string; p_driving: number; p_waiting: number; p_drives: string[] };
        const job = (ledger.tables.fl2_jobs ?? []).find(row => (row as { id?: string }).id === call.p_job);
        if (job) Object.assign(job, { driving_minutes: call.p_driving, waiting_minutes: call.p_waiting, working_minutes: call.p_driving + call.p_waiting, drive_ids: call.p_drives, review_state: "confirmed" });
      } else if (request.method() === "PATCH") {
        // An update changes the stored rows and answers with them, as PostgREST does with return=representation.
        const stored = (ledger.tables[table] ?? []).filter(matches);
        answer = stored.map(row => Object.assign(row as object, body as object));
      } else if (table in ledger.tables) {
        // Rows written are read back like the database would: kept, with an id.
        answer = rows.map(row => ({ id: "new-" + ledger.writes.length + "-" + Math.random().toString(36).slice(2, 6), ...(row as object) }));
        ledger.tables[table]?.push(...answer);
      }
      const wantsRows = new URL(request.url()).searchParams.has("select");
      const one = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
      await route.fulfill(wantsRows ? { status: 201, json: one ? (answer[0] ?? null) : answer } : { status: 201, body: "" });
      return;
    }
    if (path.endsWith("/shares") && request.method() === "POST") {
      const row = request.postDataJSON() as { code: string; public_fare: unknown };
      saved.set(row.code, row.public_fare);
      await route.fulfill({ status: 201, body: "" });
      return;
    }
    if (path.endsWith("/rpc/fl_get_report_share")) {
      // Anyone with the code reads that one copy, as the database function answers it.
      const { p_code } = request.postDataJSON() as { p_code: string };
      const row = (ledger?.tables.fl2_report_shares ?? []).find(share => (share as { code?: string }).code === p_code) as { snapshot?: unknown } | undefined;
      await route.fulfill({ json: row?.snapshot ?? null });
      return;
    }
    if (path.endsWith("/rpc/fl_get_public_fare")) {
      const { p_code } = request.postDataJSON() as { p_code: string };
      await route.fulfill({ json: saved.get(p_code) ?? null });
      return;
    }
    const body = path.endsWith("/fares") ? fares : path.endsWith("/grid_cells") ? catalog.grid : path.endsWith("/base_rules") ? catalog.rules : [];
    await route.fulfill({ json: body });
  });
  return saved;
}

/** A new driver's ledger: nothing saved yet. */
export function emptyLedger(): Ledger {
  const names = ["fl2_route_prices", "calc_configs", "calc_trips", "fl2_rentals", "fl2_jobs", "fl2_segments", "fl2_expenses", "fl2_fuel_purchases", "fl2_fuel_allocations", "fl2_payments", "fl2_reconciliations"];
  return { tables: Object.fromEntries(names.map(name => [name, []])), writes: [] };
}

/** The owner's ledger as the database would answer it, and every row the app writes. */
export type Ledger = {
  tables: Record<string, unknown[]>;
  writes: { table: string; row: unknown; method?: string }[];
  /** Writes fail as with no signal. Playwright's offline mode still lets mocked routes answer, so this stands in for it. */
  offline?: boolean;
};

export const OWNER_ID = "5ef9a6f2-14c6-4325-a934-e98e20110fa7";
/** Another driver with an account of their own (made up). */
export const DRIVER_ID = "0b6d1f3e-2c4a-4e8b-9f10-7a5c3d2e1b0a";

/** Starts the app signed in as the owner: a saved Supabase session, as after Google sign-in. */
export async function signInAsOwner(page: Page) {
  await signInAs(page, OWNER_ID, "driver@example.com");
}

/** Starts the app signed in as any account: a saved Supabase session, as after Google sign-in. */
export async function signInAs(page: Page, id: string, email: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const user = { id, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "google" }, user_metadata: {}, created_at: "2026-11-01T00:00:00Z" };
  const token = encode({ alg: "HS256", typ: "JWT" }) + "." + encode({ sub: id, email: user.email, role: "authenticated", aud: "authenticated", exp }) + ".signature";
  const session = { access_token: token, refresh_token: "refresh", token_type: "bearer", expires_in: 86400, expires_at: exp, user };
  await page.addInitScript(value => localStorage.setItem("sb-axmamofelrnewhbtkwlu-auth-token", value), JSON.stringify(session));
  await page.route("**/auth/v1/**", route => route.fulfill({ json: route.request().url().includes("/user") ? user : session }));
}

/**
 * The Aximote proxy for the owner: their drives come in with the key they saved in Settings, and every other
 * request is answered by `answer`.
 */
export async function ownerAximote(page: Page, answer: (route: Route) => Promise<void> | void) {
  await page.route("**/api/aximote**", route =>
    new URL(route.request().url()).searchParams.has("status") ? route.fulfill({ json: { connected: true, saved: true } }) : answer(route));
}

/** A made-up GPX track along the given points (latitude, longitude), as Aximote's route export sends one. */
export function gpxTrack(points: [number, number][]): string {
  const at = Date.parse("2026-11-26T13:00:00Z");
  const steps: string[] = [];
  points.forEach(([lat, lon], index) => {
    const next = points[index + 1];
    const parts = next ? 8 : 1;
    for (let part = 0; part < parts; part++) {
      const t = part / parts;
      const [la, lo] = next ? [lat + (next[0] - lat) * t, lon + (next[1] - lon) * t] : [lat, lon];
      steps.push('<trkpt lat="' + la.toFixed(5) + '" lon="' + lo.toFixed(5) + '"><time>' + new Date(at + steps.length * 20_000).toISOString() + "</time></trkpt>");
    }
  });
  return '<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>' + steps.join("") + "</trkseg></trk></gpx>";
}

/** Records what the share sheet was given instead of opening it. */
export async function captureShareSheet(page: Page) {
  await page.addInitScript(() => {
    const shared: { url?: string; text?: string }[] = [];
    Object.assign(window, { __shared: shared });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: { url?: string; text?: string }) => void shared.push(data),
    });
  });
  return async () =>
    page.evaluate(() => (window as unknown as { __shared: { url?: string; text?: string }[] }).__shared);
}

export const test = base.extend<{ mocked: Page; glass: boolean }>({
  // The glass draws in software in CI, which slows every step; tests of behaviour turn it off (the controls then keep
  // their CSS look, as on a phone without WebGL2). The screen walk and the glass tests turn it on.
  glass: [false, { option: true }],
  page: async ({ page, glass }, use) => {
    if (!glass) await page.addInitScript(() => { window.__noGlass = true; });
    await use(page);
  },
  mocked: async ({ page }, use) => {
    await mockDatabase(page);
    await use(page);
  },
});
export { expect } from "@playwright/test";

/** Opens the quote's More menu and picks an item, as a driver would. */
/** Today's period is picked from the menu under the date. */
export async function period(page: Page, name: "Day" | "Week" | "Rental period" | "All time") {
  await page.getByRole("button", { name: /^Period/ }).click();
  await page.getByRole("menuitemradio", { name }).click();
}

/** Types a new price over the big one on the quote, as a driver would: tap it, type, done. */
export async function typePrice(page: Page, price: string) {
  await page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Price .*change it$/ }).click();
  await page.getByRole("textbox", { name: "Price" }).fill(price);
  await page.getByRole("textbox", { name: "Price" }).press("Enter");
}

export async function more(page: Page, item: string | RegExp) {
  await page.getByRole("button", { name: "More" }).click();
  const menu = page.getByRole("menu", { name: "More" });
  await menu.getByRole("menuitem", { name: item }).or(menu.getByRole("menuitemcheckbox", { name: item })).click();
}

/** Opens the miles and time behind the trip's minimum, from its mark on the take-home bar. */
export async function openMinimum(page: Page) {
  await page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Minimum/ }).click();
  const sheet = page.getByRole("dialog", { name: "Minimum" });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Quotes the trip's minimum. */
export async function quoteMinimum(page: Page) {
  const sheet = await openMinimum(page);
  await sheet.getByRole("button", { name: "Use as price" }).click();
  await expect(sheet).toBeHidden();
}

/** Picks an option from a row's drop-down choices, such as Group by → Toll. */
export async function choose(scope: Page | Locator, label: string, option: string | RegExp) {
  await scope.getByRole("button", { name: new RegExp("^" + label + ", ") }).click();
  const page = "goto" in scope ? scope : scope.page();
  await page.getByRole("menuitemradio", { name: option }).click();
}
