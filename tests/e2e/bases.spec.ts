import { emptyLedger, expect, mockDatabase, signInAsOwner, test } from "./fixtures";
import type { Page } from "@playwright/test";

const shot = (name: string) => ({ path: `test-results/screens/review/light-${name}.jpg`, type: "jpeg" as const, quality: 80, scale: "css" as const });
const HOME = "1 Main Street, Brooklyn, NY";

/** Drives between made-up points near New York, each a short road; Google's (asked) ones are counted in `asked`. */
async function mockDrives(page: Page, answers: Record<string, object>, kept: string[] = []) {
  const asked: string[] = [];
  const known = new Set(kept);
  await page.route("**/functions/v1/directions", async route => {
    const { from, to, ask } = route.request().postDataJSON() as { from: string; to: string; ask?: boolean };
    const key = from + " > " + to;
    if (ask && !known.has(key)) { asked.push(key); if (answers[key]) known.add(key); }
    if (known.has(key) && answers[key]) return route.fulfill({ json: answers[key] });
    return ask ? route.fulfill({ status: 404, json: { error: "not found" } }) : route.fulfill({ json: { none: true, ready: true } });
  });
  return asked;
}

const TRIP = "Monsey > Newark";
const drives = {
  [TRIP]: { miles: 39.6, minutes: 50, tolls: 9, tolls_out: 4.5, tolls_back: 4.5, polyline: "ap|yFpnacMnkcA~pV" },
  [HOME + " > Monsey"]: { miles: 44.5, minutes: 75, tolls: 30.96, tolls_out: 7.46, tolls_back: 23.5, polyline: "yxmwFrvkbMakjAnlPkA_@" },
  ["Newark > " + HOME]: { miles: 16.7, minutes: 50, tolls: 23.79, tolls_out: 23.79, tolls_back: 0, polyline: "_~vvFfzxbM_cAgqr@" },
};

function ledger() {
  const data = emptyLedger();
  data.tables.calc_configs = [{ config: { monthlyFixed: 2500, targetHours: 160, earningsTarget: 40, gasPrice: 3.6, mpg: 12.6, minivanDefault: false, ownPlaces: [{ id: "h", name: "Home", address: HOME, start: true }] } }];
  return data;
}

test("a start and end base count the empty drives in the costs, never in the price", async ({ page }) => {
  await mockDatabase(page, new Map(), ledger());
  const asked = await mockDrives(page, drives, [TRIP]);
  await signInAsOwner(page);
  await page.goto("/?f=Monsey&t=Newark");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$155");
  await page.getByRole("button", { name: "View map" }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await expect(map).toContainText("Tolls, there and back$9");
  await page.screenshot(shot("70-map-no-bases"));
  expect(asked).toEqual([]);

  await map.getByRole("button", { name: "Add start base" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Home", "Other address"]);
  await page.screenshot(shot("71-map-base-menu"));
  await page.getByRole("menuitem", { name: "Home" }).click();
  await expect(map).toContainText("Distance84.1 mi");
  await map.getByRole("button", { name: "Add end base" }).click();
  await page.getByRole("menuitem", { name: "Home" }).click();
  await expect(map).toContainText("Distance100.8 mi");
  await expect(map).toContainText("Drive2 hr 55 min");
  await expect(map).toContainText("Tolls$35.75");
  expect(asked).toEqual([HOME + " > Monsey", "Newark > " + HOME]);
  await page.waitForTimeout(1500);
  await page.screenshot(shot("72-map-both-bases"));
  await map.getByRole("button", { name: "Close" }).click();
  await expect(price).toContainText("$155");
  await expect(price.getByRole("group", { name: "Take-home" })).toContainText(/Take-home\$44\.78.*Car−\$45\.64.*Gas−\$28\.83.*Tolls−\$35\.75/);
  await page.screenshot(shot("73-quote-with-bases"));
  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: /^Your rate\s*\$145/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Taken off, the trip counts as before.
  await page.getByRole("button", { name: "View map" }).click();
  await map.getByRole("button", { name: "Remove end base" }).click();
  await expect(map.getByRole("button", { name: "Add end base" })).toBeVisible();
  await expect(map).toContainText("Distance84.1 mi");
  await map.getByRole("button", { name: "Remove start base" }).click();
  await expect(map).toContainText("Tolls, there and back$9");
});

test("on a return the end base's drive runs from the pickup, on the road already kept", async ({ page }) => {
  await mockDatabase(page, new Map(), ledger());
  const asked = await mockDrives(page, drives, [TRIP, HOME + " > Monsey", "Newark > " + HOME]);
  await signInAsOwner(page);
  await page.goto("/?f=Monsey&t=Newark&trip=round");
  await page.getByRole("button", { name: "View map" }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await map.getByRole("button", { name: "Add end base" }).click();
  await page.getByRole("menuitem", { name: "Home" }).click();
  // Both ways, then Monsey to Home: the kept drive the other way, with its drive back's tolls.
  await expect(map).toContainText("Distance123.7 mi");
  await expect(map).toContainText("Tolls$32.50");
  expect(asked).toEqual([]);
});

test("a base Google can't reach says so in red, on the map and on the quote", async ({ page }) => {
  await mockDatabase(page, new Map(), ledger());
  await mockDrives(page, { [TRIP]: drives[TRIP] ?? {} }, [TRIP]);
  await signInAsOwner(page);
  await page.goto("/?f=Monsey&t=Newark");
  await page.getByRole("button", { name: "View map" }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await map.getByRole("button", { name: "Add start base" }).click();
  await page.getByRole("menuitem", { name: "Home" }).click();
  await expect(map.getByRole("status")).toHaveText("Not found");
  await page.screenshot(shot("74-map-base-not-found"));
  await expect(map).toContainText("Distance39.6 mi");
  await map.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("region", { name: "Price" }).getByRole("button", { name: /^Start base\s*Not found/ })).toBeVisible();
});

test("a visitor's map has no bases", async ({ mocked: page }) => {
  await mockDrives(page, drives, [TRIP]);
  await page.goto("/?f=Monsey&t=Newark");
  await page.getByRole("button", { name: "View map" }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await expect(map).toContainText("Tolls, there and back$9");
  await expect(map).not.toContainText("base");
});

test("a base can be any other place", async ({ page }) => {
  await mockDatabase(page, new Map(), ledger());
  const asked = await mockDrives(page, { ...drives, "Borough Park > Monsey": { miles: 55.9, minutes: 90, tolls: 10.25, tolls_out: 0, tolls_back: 10.25 } }, [TRIP]);
  await signInAsOwner(page);
  await page.goto("/?f=Monsey&t=Newark");
  await page.getByRole("button", { name: "View map" }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await map.getByRole("button", { name: "Add start base" }).click();
  await page.getByRole("menuitem", { name: "Other address" }).click();
  const picker = page.getByRole("dialog", { name: "Start base" });
  await picker.getByLabel("Search places").fill("Borough");
  await picker.getByRole("button", { name: /^Borough Park/ }).first().click();
  await expect(map).toContainText("Start baseBorough Park");
  await expect(map).toContainText("Distance95.5 mi");
  expect(asked).toEqual(["Borough Park > Monsey"]);
});

test("charging for the drive back on a return goes by where the trip ends, as the Map does", async ({ page }) => {
  const data = ledger();
  data.tables.fl2_pricing = [{ id: 1, config: { drivePerMile: 1 } }];
  await mockDatabase(page, new Map(), data);
  // Google's drives differ, so a charge for the wrong one shows: Monsey to Home is 47 miles, Newark to Home 16.7.
  const asked = await mockDrives(page, { ...drives, ["Monsey > " + HOME]: { miles: 47, minutes: 80, tolls: 0, tolls_out: 0, tolls_back: 0 } }, [TRIP]);
  await signInAsOwner(page);
  await page.goto("/?f=Monsey&t=Newark");
  const charge = page.getByRole("switch", { name: /^Charge drive back/ });
  const price = page.getByRole("region", { name: "Price" });
  await charge.click({ force: true });
  await expect(price).toContainText("Drive back$16.70");
  // Return ends the trip at the pickup, so that charge goes off, and a new one is for the drive from there.
  await page.getByRole("switch", { name: "Return" }).click({ force: true });
  await expect(charge).not.toBeChecked();
  await expect(price).not.toContainText("Drive back");
  await charge.click({ force: true });
  await expect(price).toContainText("Drive back$47");
  expect(asked).toEqual(["Newark > " + HOME, "Monsey > " + HOME]);
});
