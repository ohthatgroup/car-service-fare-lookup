import { writeFileSync, mkdirSync } from "node:fs";
import { expect, gpxTrack, mockDatabase, ownerAximote, signInAsOwner, test, type Ledger } from "./fixtures";

// Diagnostic only: records the Match drive sheet frame by frame while matching, to see what moves.
function ledger(): Ledger {
  return {
    tables: {
      calc_configs: [{ config: { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.5, mpg: 12.6, minivanDefault: false } }],
      fl2_rentals: [],
      fl2_jobs: [{ id: "j1", business_date: "2026-11-26", pickup: "Borough Park", destination: "JFK", status: "completed", review_state: "confirmed", fare: 85, working_minutes: 90, drive_ids: ["d1"], created_at: "2026-11-26T14:01:00Z" }],
      fl2_segments: [{ id: "d1", job_id: "j1", category: "passenger", source: "aximote", source_key: "csv:1", distance_mi: 18.4, duration_minutes: 45 }],
    },
    writes: [],
  };
}

const trips = [
  { source_key: "api:v1:a", started_at: "2026-11-26T13:00:00Z", ended_at: "2026-11-26T13:15:00Z", distance_mi: 3, duration_minutes: 15, fuel_gallons: 0.2, origin: "Brooklyn", destination: "Brooklyn" },
  { source_key: "api:v1:b", started_at: "2026-11-26T13:20:00Z", ended_at: "2026-11-26T14:00:00Z", distance_mi: 18, duration_minutes: 40, fuel_gallons: 1.4, origin: "Brooklyn", destination: "Jamaica" },
  { source_key: "api:v1:c", started_at: "2026-11-26T17:00:00Z", ended_at: "2026-11-26T17:30:00Z", distance_mi: 12, duration_minutes: 30, fuel_gallons: 1, origin: "Jamaica", destination: "Brooklyn" },
];

const recorder = () => {
  const log: unknown[] = [];
  (window as unknown as { __log: unknown[] }).__log = log;
  const ids = new WeakMap<Element, number>();
  let next = 1;
  let last = "";
  const start = performance.now();
  const frame = () => {
    const dialogs = [...document.querySelectorAll("dialog[open]")];
    const parts = dialogs.map(dialog => {
      if (!ids.has(dialog)) ids.set(dialog, next++);
      const box = dialog.getBoundingClientRect();
      const title = dialog.querySelector("h2")?.textContent ?? "";
      const card = dialog.querySelector("section[aria-label='Drive']");
      const lines = card ? [...card.querySelectorAll("p")].map(p => p.textContent).join(" | ") : "";
      return `#${ids.get(dialog)} ${title} top=${Math.round(box.top)} h=${Math.round(box.height)} ${lines}`;
    });
    const line = parts.join(" || ");
    if (line !== last) {
      log.push(`${Math.round(performance.now() - start)}ms ${line}`);
      last = line;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const note = (text: string) => log.push(`${Math.round(performance.now() - start)}ms   ${text}`);
  for (const type of ["transitionrun", "transitionstart", "transitionend", "transitioncancel"]) {
    document.addEventListener(type, event => {
      const e = event as TransitionEvent;
      if (e.target instanceof HTMLDialogElement) note(`${type} ${e.propertyName} ${e.target.querySelector("h2")?.textContent ?? ""}`);
    }, true);
  }
  const fetch0 = window.fetch;
  window.fetch = async (...args) => {
    const url = String(args[0] instanceof Request ? args[0].url : args[0]);
    const name = url.replace(/^https?:\/\/[^/]+/, "").slice(0, 70);
    note("fetch> " + name);
    try { return await fetch0(...args); } finally { note("fetch< " + name); }
  };
  new MutationObserver(records => {
    for (const r of records) for (const n of r.addedNodes) if (n instanceof HTMLStyleElement || n instanceof HTMLLinkElement || n instanceof HTMLScriptElement) note("head+ " + n.tagName + " " + ((n as HTMLLinkElement).href || (n as HTMLScriptElement).src || "").slice(-40));
  }).observe(document.documentElement, { childList: true, subtree: true });
  let prev = performance.now();
  const gap = (now: number) => { if (now - prev > 60) note(`frame gap ${Math.round(now - prev)}ms`); prev = now; requestAnimationFrame(gap); };
  requestAnimationFrame(gap);
};

async function setup(page: import("@playwright/test").Page, db: Ledger, failRoute = "") {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  await mockDatabase(page, new Map(), db);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await ownerAximote(page, route => {
    const trip = new URL(route.request().url()).searchParams.get("tripId");
    if (trip === failRoute) return route.fulfill({ status: 502, json: { error: "no route" } });
    if (trip) return route.fulfill({ body: gpxTrack([[40.6413, -73.7781], [40.66, -73.81], [40.65, -73.9], [40.6345, -73.996]]), contentType: "application/gpx+xml" });
    return route.fulfill({ json: { trips } });
  });
  await page.addInitScript(recorder);
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Match drives, 3" })).toBeVisible();
}

async function dump(page: import("@playwright/test").Page, name: string) {
  const log = await page.evaluate(() => (window as unknown as { __log: string[] }).__log);
  mkdirSync("test-results/screens", { recursive: true });
  writeFileSync(`test-results/screens/diag-${name}.txt`, log.join("\n"));
  console.log(`=====DIAG ${name}\n` + log.join("\n") + "\n=====END");
}

test("diag: match all, a server sync adds an earlier drive mid-run", async ({ page }) => {
  const db = ledger();
  await setup(page, db, "c");
  await page.getByRole("button", { name: "Match drives, 3" }).click();
  const day = page.getByRole("dialog", { name: "Thu, Nov 26" });
  await day.getByRole("button", { name: "Match 3 drives" }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await expect(match).toContainText("1 of 3");
  await page.waitForTimeout(1500);
  // A drive saved on its own (as the quarter-hour sync does) lands on the server before the next refetch.
  (db.tables.fl2_segments ?? []).push({ id: "z", user_id: null, job_id: null, category: "unclassified", source: "aximote", source_key: "api:v1:z", business_date: "2026-11-26",
    started_at: "2026-11-26T12:00:00Z", ended_at: "2026-11-26T12:10:00Z", distance_mi: 2, duration_minutes: 10, origin: "Brooklyn", destination: "Brooklyn" });
  await match.getByRole("button", { name: "Confirm" }).click();
  await page.waitForTimeout(2500);
  await match.getByRole("button", { name: /Confirm|Choose/ }).first().click();
  await page.waitForTimeout(2500);
  await dump(page, "all");
});

test("diag: one drive, confirm, back to the day", async ({ page }) => {
  const db = ledger();
  await setup(page, db);
  await page.getByRole("button", { name: "Match drives, 3" }).click();
  const day = page.getByRole("dialog", { name: "Thu, Nov 26" });
  await day.getByRole("button", { name: /^Match the 8:00/ }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await page.waitForTimeout(1500);
  await match.getByRole("button", { name: "Confirm" }).click();
  await page.waitForTimeout(2500);
  await dump(page, "one");
});

test("diag: a style added while a sheet is open", async ({ page }) => {
  const db = ledger();
  await setup(page, db);
  await page.getByRole("button", { name: "Match drives, 3" }).click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const style = document.createElement("style"); style.textContent = ".nothing-here { color: red; }"; document.head.append(style); });
  await page.waitForTimeout(800);
  await page.evaluate(() => { document.documentElement.style.setProperty("--x", "1"); });
  await page.waitForTimeout(800);
  await dump(page, "style");
});
