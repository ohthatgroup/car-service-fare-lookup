import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { emptyLedger, expect, mockDatabase, signInAsOwner, test } from "./fixtures";

/**
 * Review screens of the Deliveries tab as it stands, and of the redesign's mockups in the lab. The run page is a
 * made-up copy of the private one (same code, made-up people and stops), so nothing here is real.
 */

const RUN = readFileSync("tests/fixtures/delivery-run-sample.html", "utf8");
const KEY = "brooklyn-run.2026-12-08.v1";
const shot = (name: string) => ({ path: `test-results/screens/review/light-${name}.jpg`, type: "jpeg" as const, quality: 80, scale: "css" as const });
const frame = (page: Page) => page.frameLocator('iframe[title="Brooklyn Run"]');

type Outcome = { status: "delivered" | "missed"; at: string; note: string; photo: null };
const delivered = (minute: number): Outcome => ({ status: "delivered", at: `2026-12-08T17:${String(minute).padStart(2, "0")}:00Z`, note: "", photo: null });
const missed = (minute: number, note: string): Outcome => ({ status: "missed", at: `2026-12-08T17:${String(minute).padStart(2, "0")}:00Z`, note, photo: null });

function state(outcomes: Record<number, Outcome>, last: number | null) {
  return { done: Object.entries(outcomes).filter(([, e]) => e.status === "delivered").map(([id]) => Number(id)), outcomes, last, priorOutcome: null };
}

const MID = state({ 1: delivered(5), 2: delivered(9), 3: delivered(14), 4: delivered(15), 5: delivered(21), 6: missed(22, "No answer. Left with the neighbor in 2A."), 7: delivered(28) }, 7);

async function launcher(page: Page, saved?: unknown) {
  await page.clock.setFixedTime(new Date("2026-12-08T17:30:00Z"));
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAsOwner(page);
  await page.route("**/rest/v1/owner_delivery_runs?**", route => route.fulfill({ json: [{ frame_gzip_base64: gzipSync(RUN).toString("base64") }] }));
  await page.route("**/example.supabase.co/**", route => route.abort());
  await page.goto("/deliveries");
  await expect(page.getByRole("button", { name: "Open in FareLookup" })).toBeVisible();
  if (saved) await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(saved)] as const);
}

async function open(page: Page) {
  await page.getByRole("button", { name: "Open in FareLookup" }).click();
  // On a stop the run page hides its own header, so wait for the checklist itself.
  await expect(frame(page).locator("#view > *").first()).toBeVisible();
  await page.waitForTimeout(600);
}

test("today's Deliveries tab: launcher, a fresh run and its sheets", async ({ page }) => {
  await launcher(page);
  await page.waitForTimeout(400);
  await page.screenshot(shot("80a-deliveries-launcher"));
  await open(page);
  await page.screenshot(shot("80b-run-first-stop"));
  await frame(page).locator('.drive-map-controls button[aria-label="All stops"]').click();
  await page.waitForTimeout(300);
  await page.screenshot(shot("80c-run-stop-sheet-import"));
  await frame(page).getByRole("button", { name: "Close" }).click();
  await frame(page).getByRole("button", { name: "Map", exact: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot(shot("80d-run-map-view"));
  await page.screenshot({ ...shot("80d2-run-map-view-full"), fullPage: false });
  await frame(page).locator("body").evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);
  await page.screenshot(shot("80d3-run-map-view-bottom"));
});

test("today's Deliveries tab: halfway through a run", async ({ page }) => {
  await launcher(page, MID);
  await open(page);
  await page.screenshot(shot("81a-run-midway-stop"));
  await frame(page).getByRole("button", { name: /not delivered$/ }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot(shot("81b-run-not-delivered-sheet"));
  await frame(page).getByRole("button", { name: "Cancel" }).click();
  await frame(page).getByRole("button", { name: /^Marked/ }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot(shot("81c-run-marked-drawer"));
  await frame(page).getByRole("button", { name: "Close" }).click();
  await frame(page).getByRole("button", { name: "All stops", exact: true }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot(shot("81d-run-all-stops"));
  await frame(page).locator('.stopline').nth(2).click();
  await page.waitForTimeout(400);
  await page.screenshot(shot("81e-run-done-stop"));
});

test("today's Deliveries tab: a finished run and its report", async ({ page }) => {
  const all: Record<number, Outcome> = {};
  for (let id = 1; id <= 14; id++) all[id] = id === 6 ? missed(22, "No answer. Left with the neighbor in 2A.") : id === 11 ? missed(40, "Wrong building. Brought back.") : delivered(5 + id * 3);
  await launcher(page, state(all, 14));
  await open(page);
  await page.screenshot(shot("82a-run-complete"));
  await frame(page).getByRole("button", { name: "View delivery report" }).click();
  await page.waitForTimeout(400);
  await page.screenshot(shot("82b-run-report"));
});

for (const screen of ["runs", "stop", "stop-done", "person", "missed", "stops", "import", "addresses", "route", "complete", "today"]) {
  test(`redesign mockup: ${screen}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-08T17:30:00Z"));
    await mockDatabase(page);
    await page.goto(`/lab?deliveries=${screen}`);
    await expect(page.locator("[data-lab-ready]")).toBeAttached({ timeout: 15_000 });
    // Map tiles come from OpenFreeMap; give them a moment, and shoot anyway if they don't come.
    await page.locator('[data-map][data-ready="true"]').first().waitFor({ timeout: 12_000 }).catch(() => undefined);
    await page.waitForTimeout(700);
    await page.screenshot(shot(`90-mock-${screen}`));
  });
}
