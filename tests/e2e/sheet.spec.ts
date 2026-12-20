import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Where the About sheet's top edge is on every frame while it is open. */
const watchAbout = () => {
  const tops: number[] = [];
  (window as unknown as { __tops: number[] }).__tops = tops;
  const frame = () => {
    const sheet = [...document.querySelectorAll("dialog.sheet[open]")].find(dialog => dialog.querySelector("h2")?.textContent === "About these prices");
    if (sheet) tops.push(Math.round(sheet.getBoundingClientRect().top));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};
const drops = async (page: Page) => {
  const seen = await page.evaluate(() => (window as unknown as { __tops: number[] }).__tops.splice(0));
  return seen.flatMap((top, index) => (index && top > (seen[index - 1] ?? 0) + 1 ? [`${seen[index - 1]} → ${top}`] : []));
};

test("a sheet lands and stays where it landed, lets go of its slide, and closes by its button or by Escape", async ({ mocked: page }) => {
  await page.addInitScript(watchAbout);
  await page.goto("/");
  const about = page.getByRole("dialog", { name: "About these prices" });
  for (const close of ["button", "Escape"] as const) {
    await page.getByRole("button", { name: "About these prices" }).click();
    await expect(about).toBeVisible();
    // Long past its slide: a slide that let go as it ended drew the sheet back near the bottom here. Checked on the
    // first open: opened again, WebKit draws the sheet at the top for one frame before its slide starts.
    await page.waitForTimeout(1200);
    const jumps = await drops(page);
    if (close === "button") expect(jumps).toEqual([]);
    // Landed, nothing holds it: the slide down on closing is free to play.
    await expect.poll(() => about.evaluate(sheet => sheet.getAnimations().length)).toBe(0);
    if (close === "button") await about.getByRole("button", { name: "Cancel" }).click();
    else await page.keyboard.press("Escape");
    await expect(page.locator("dialog.sheet[open]")).toHaveCount(0);
  }
});
