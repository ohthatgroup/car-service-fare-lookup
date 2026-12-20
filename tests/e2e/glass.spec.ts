import type { Page } from "@playwright/test";
import { emptyLedger, expect, mockDatabase, signInAsOwner, test } from "./fixtures";

/**
 * Liquid Glass UI's glass draws where the browser has WebGL2, and the controls keep their CSS look where it
 * hasn't. This logs which one CI's browser got, saves review shots, and logs what the glass costs in time.
 */
const review = (name: string) => ({ path: `test-results/screens/review/glass-${name}.jpg`, type: "jpeg" as const, quality: 80, scale: "css" as const });

async function owner(page: Page) {
  await page.clock.setFixedTime(new Date("2026-11-24T18:00:00Z"));
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAsOwner(page);
  await page.route("**/www.hebcal.com/**", route => route.abort());
  await page.route("**/api/aximote**", route => route.fulfill({ json: { connected: false } }));
}

/**
 * CI's browser draws WebGL in software. The first sheet glass a browser draws compiles its shaders there: 9 s in the
 * first test of a run (the tab bar's glass, 3 s), about 1 s once compiled. A phone's GPU does both at once.
 */
const FIRST_DRAW = { timeout: 20_000 };

test.describe("glass on", () => {
  test.use({ glass: true });
  for (const theme of ["light", "dark"] as const) {
    test(`glass on the quote screen and the tab bar, ${theme}`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.emulateMedia({ colorScheme: theme });
      await owner(page);
      await page.goto("/");
      const webgl2 = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
      const bar = page.getByRole("navigation", { name: "Sections" }).getByRole("tablist");
      await expect(bar).toBeVisible();
      if (webgl2) await expect(bar).toHaveAttribute("data-glass-ready", /.*/, FIRST_DRAW);
      await page.waitForTimeout(600);
      console.log(`[glass] ${theme}: webgl2=${webgl2} ready=${await page.locator("[data-glass-ready]").count()} hosts=${await page.locator("[data-glass-host]").count()}`);
      await page.screenshot(review(`${theme}-1-quote`));
      await page.getByRole("tab", { name: "Dashboard" }).click();
      await expect(page.getByRole("tab", { name: "Dashboard" })).toHaveAttribute("aria-selected", "true");
      await page.waitForTimeout(1500);
      await page.screenshot(review(`${theme}-2-today-hovered`));
      // A finger lifts; a mouse stays over the tab and keeps the lens lit. Move it away, as a finger would.
      await page.mouse.move(5, 5);
      await page.waitForTimeout(1500);
      await page.screenshot(review(`${theme}-2-today`));
      // A sheet in glass, once it has slid up.
      await page.getByRole("tab", { name: "Quote" }).click();
      await page.getByRole("button", { name: "About these prices" }).click();
      const sheet = page.locator("dialog.sheet[open]");
      await expect(sheet).toBeVisible();
      if (webgl2) await expect(sheet.locator(".sheet-glass")).toHaveAttribute("data-glass-ready", /.*/, FIRST_DRAW);
      await page.mouse.move(5, 5);
      await page.waitForTimeout(800);
      await page.screenshot(review(`${theme}-3-sheet`));
    });
  }
});

/** Ten trips between two tabs, and the frames of a scroll, timed in the page. */
async function cost(page: Page) {
  await owner(page);
  await page.goto("/");
  await expect(page.getByRole("tablist")).toBeVisible();
  await page.waitForTimeout(800);
  const started = Date.now();
  for (let i = 0; i < 5; i++) {
    await page.getByRole("tab", { name: "Dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await page.getByRole("tab", { name: "Quote" }).click();
    await expect(page.getByRole("heading", { name: "FareLookup", level: 1 })).toBeVisible();
  }
  const taps = Date.now() - started;
  const frames = await page.evaluate(async () => {
    const gaps: number[] = [];
    let last = performance.now();
    let on = true;
    const tick = (now: number) => { gaps.push(now - last); last = now; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    for (let y = 0; y < 30; y++) { window.scrollBy(0, y < 15 ? 20 : -20); await new Promise(r => setTimeout(r, 16)); }
    await new Promise(r => setTimeout(r, 500));
    on = false;
    gaps.sort((a, b) => a - b);
    return { median: Math.round(gaps[Math.floor(gaps.length / 2)] ?? 0), worst: Math.round(gaps[gaps.length - 1] ?? 0), count: gaps.length };
  });
  return { taps, ...frames };
}

for (const glass of [false, true]) {
  test.describe(`cost, glass ${glass ? "on" : "off"}`, () => {
    test.use({ glass });
    test(`what the glass costs, glass ${glass ? "on" : "off"}`, async ({ page }) => {
      test.setTimeout(90_000);
      const result = await cost(page);
      console.log(`[glass-cost] glass=${glass} tabTrips=${result.taps}ms frames median=${result.median}ms worst=${result.worst}ms n=${result.count}`);
    });
    test(`what a glass sheet costs, glass ${glass ? "on" : "off"}`, async ({ page }) => {
      test.setTimeout(90_000);
      await owner(page);
      await page.goto("/");
      await expect(page.getByRole("tablist")).toBeVisible();
      const started = Date.now();
      for (let i = 0; i < 4; i++) {
        await page.getByRole("button", { name: "About these prices" }).click();
        await expect(page.locator("dialog.sheet[open]")).toBeVisible();
        await page.waitForTimeout(600);
        await page.keyboard.press("Escape");
        await expect(page.locator("dialog.sheet[open]")).toHaveCount(0);
      }
      const opens = Date.now() - started - 4 * 600;
      await page.getByRole("button", { name: "About these prices" }).click();
      await page.waitForTimeout(800);
      const frames = await page.evaluate(async () => {
        const box = document.querySelector("dialog.sheet[open] .sheet-scroll");
        const gaps: number[] = [];
        let last = performance.now();
        let on = true;
        const tick = (now: number) => { gaps.push(now - last); last = now; if (on) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        for (let y = 0; y < 40; y++) { box?.scrollBy(0, y < 20 ? 15 : -15); await new Promise(r => setTimeout(r, 16)); }
        await new Promise(r => setTimeout(r, 500));
        on = false;
        gaps.sort((a, b) => a - b);
        return { median: Math.round(gaps[Math.floor(gaps.length / 2)] ?? 0), worst: Math.round(gaps[gaps.length - 1] ?? 0), n: gaps.length, scrollable: (box?.scrollHeight ?? 0) - (box?.clientHeight ?? 0) };
      });
      console.log(`[glass-cost] sheet glass=${glass} fourOpens=${opens}ms scroll frames median=${frames.median}ms worst=${frames.worst}ms n=${frames.n} room=${frames.scrollable}px`);
    });
  });
}
