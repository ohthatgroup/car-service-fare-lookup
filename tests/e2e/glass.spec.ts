import { emptyLedger, expect, mockDatabase, signInAsOwner, test } from "./fixtures";

/**
 * Liquid Glass UI's glass draws where the browser has WebGL2, and the controls keep their CSS look where it
 * hasn't. Either way the screen works; this logs which one CI's browser got and saves review shots.
 */
const review = (name: string) => ({ path: `test-results/screens/review/glass-${name}.jpg`, type: "jpeg" as const, quality: 80, scale: "css" as const });

for (const theme of ["light", "dark"] as const) {
  test(`glass on the quote screen and the tab bar, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.clock.setFixedTime(new Date("2026-11-24T18:00:00Z"));
    await mockDatabase(page, new Map(), emptyLedger());
    await signInAsOwner(page);
    await page.route("**/www.hebcal.com/**", route => route.abort());
    await page.route("**/api/aximote**", route => route.fulfill({ json: { connected: false } }));
    await page.goto("/");
    const webgl2 = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
    const bar = page.getByRole("navigation", { name: "Sections" }).getByRole("tablist");
    await expect(bar).toBeVisible();
    if (webgl2) await expect(bar).toHaveAttribute("data-glass-ready", /.*/);
    await page.waitForTimeout(600);
    console.log(`[glass] ${theme}: webgl2=${webgl2} ready=${await page.locator("[data-glass-ready]").count()} hosts=${await page.locator("[data-glass-host]").count()}`);
    await page.screenshot(review(`${theme}-1-quote`));
    await page.getByRole("tab", { name: "Today" }).click();
    await expect(page.getByRole("tab", { name: "Today" })).toHaveAttribute("aria-selected", "true");
    await page.waitForTimeout(900);
    await page.screenshot(review(`${theme}-2-today`));
    await page.getByRole("button", { name: "More" }).first().click().catch(() => undefined);
    await page.waitForTimeout(700);
    await page.screenshot(review(`${theme}-3-menu`));
  });
}
