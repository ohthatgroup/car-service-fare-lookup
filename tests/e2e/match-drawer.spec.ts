import type { Page } from "@playwright/test";
import { expect, gpxTrack, mockDatabase, ownerAximote, signInAsOwner, test, type Ledger } from "./fixtures";

/** The match drawer stays put: it lands without a jump, the page under it can't be dragged, and its run of drives is fixed. */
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

/** Where each open sheet's top edge is on every frame, newest sheet last. */
const watchSheets = () => {
  const tops: Record<string, number[]> = {};
  (window as unknown as { __tops: typeof tops }).__tops = tops;
  const frame = () => {
    for (const dialog of document.querySelectorAll("dialog.sheet[open]")) {
      const name = dialog.querySelector("h2")?.textContent ?? "";
      (tops[name] ??= []).push(Math.round(dialog.getBoundingClientRect().top));
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

async function open(page: Page, db: Ledger) {
  await page.clock.setFixedTime(new Date("2026-11-26T18:00:00Z"));
  await mockDatabase(page, new Map(), db);
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await ownerAximote(page, route => new URL(route.request().url()).searchParams.get("tripId")
    ? route.fulfill({ body: gpxTrack([[40.6413, -73.7781], [40.66, -73.81], [40.65, -73.9], [40.6345, -73.996]]), contentType: "application/gpx+xml" })
    : route.fulfill({ json: { trips } }));
  await page.addInitScript(watchSheets);
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Match drives, 3" })).toBeVisible();
}

test("the day and the match drawer slide up and land without jumping back, and the page under them stands still", async ({ page }) => {
  await open(page, ledger());
  const root = () => page.evaluate(() => { const style = getComputedStyle(document.documentElement); return style.overflow + " " + style.overscrollBehaviorY; });
  expect(await root()).not.toContain("hidden");
  await page.getByRole("button", { name: "Match drives, 3" }).click();
  const day = page.getByRole("dialog", { name: "Thu, Nov 26" });
  await day.getByRole("button", { name: "Match 3 drives" }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await expect(match).toContainText("1 of 3");
  // The route's map loads in the drawer while it slides; give both time to land.
  await page.waitForTimeout(2000);
  expect(await root()).toBe("hidden none");
  const tops = await page.evaluate(() => (window as unknown as { __tops: Record<string, number[]> }).__tops);
  for (const name of ["Thu, Nov 26", "Match drive"]) {
    const seen = tops[name] ?? [];
    expect(seen.length, name).toBeGreaterThan(5);
    // Each frame is as high as the one before or higher: the sheet only ever moves up, then stays.
    const drops = seen.flatMap((top, index) => (index && top > (seen[index - 1] ?? 0) + 1 ? [`${seen[index - 1]} → ${top}`] : []));
    expect(drops, name).toEqual([]);
  }
  await match.getByRole("button", { name: "Close" }).click();
  await day.getByRole("button", { name: "Close" }).click();
  await expect(page.locator("dialog.sheet[open]")).toHaveCount(0);
  expect(await root()).not.toContain("hidden");
});

test("a drive saved on its own during Match all waits on the day: the run and its count stay as they started", async ({ page }) => {
  const db = ledger();
  await open(page, db);
  await page.getByRole("button", { name: "Match drives, 3" }).click();
  const day = page.getByRole("dialog", { name: "Thu, Nov 26" });
  await day.getByRole("button", { name: "Match 3 drives" }).click();
  const match = page.getByRole("dialog", { name: "Match drive" });
  await expect(match).toContainText("1 of 3");
  // The quarter-hour sync saves an earlier drive while the first one is on screen.
  (db.tables.fl2_segments ?? []).push({ id: "z", job_id: null, category: "unclassified", source: "aximote", source_key: "api:v1:z", business_date: "2026-11-26",
    started_at: "2026-11-26T12:00:00Z", ended_at: "2026-11-26T12:10:00Z", distance_mi: 2, duration_minutes: 10, origin: "Brooklyn", destination: "Brooklyn" });
  await match.getByRole("button", { name: "Confirm" }).click();
  await expect(match).toContainText("2 of 3");
  await expect(match).toContainText("8:20 AM");
  await match.getByRole("button", { name: "Confirm" }).click();
  await expect(match).toContainText("3 of 3");
  await expect(match).toContainText("12:00 PM");
  await match.getByRole("button", { name: "Close" }).click();
  await day.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Match drives, 2" })).toBeVisible();
});
