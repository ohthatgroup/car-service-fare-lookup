import { gzipSync } from "node:zlib";
import { DRIVER_ID, emptyLedger, expect, mockDatabase, signInAs, signInAsOwner, test } from "./fixtures";

test("the owner can launch the private Brooklyn Run from a Deliveries tab", async ({ page }) => {
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAsOwner(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Sections" });
  await nav.getByRole("link", { name: "Deliveries" }).click();
  await expect(page).toHaveURL(/\/deliveries$/);
  const launcher = page.getByRole("link", { name: "Open Brooklyn Run" });
  await expect(launcher).toHaveAttribute("href", "https://brooklyn-delivery-run.inbox405419.chatgpt.site");
  await expect(launcher).toHaveAttribute("target", "_blank");
});

test("another driver cannot open the Deliveries tab or its direct URL", async ({ page }) => {
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  await page.goto("/deliveries");
  await expect(page).toHaveURL(/\/$/);
  const nav = page.getByRole("navigation", { name: "Sections" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link", { name: "Deliveries" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open Brooklyn Run" })).toHaveCount(0);
});

test("a signed-out visitor cannot open the direct Deliveries URL", async ({ mocked: page }) => {
  await page.goto("/deliveries");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Open Brooklyn Run" })).toHaveCount(0);
});

test("the owner opens the run inside FareLookup using an authenticated, deferred request", async ({ page }) => {
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAsOwner(page);
  let assetReads = 0;
  const packed = gzipSync('<!doctype html><h2>Sample run map</h2><button>Next stop</button>').toString("base64");
  await page.route("**/rest/v1/owner_delivery_runs?**", async route => {
    assetReads++;
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    await route.fulfill({ json: [{ frame_gzip_base64: packed }] });
  });
  await page.goto("/deliveries");
  const open = page.getByRole("button", { name: "Open in FareLookup" });
  await expect(open).toBeVisible();
  expect(assetReads).toBe(0);
  await open.click();
  await expect(page.frameLocator('iframe[title="Brooklyn Run"]').getByRole("heading", { name: "Sample run map" })).toBeVisible();
  expect(assetReads).toBe(1);
  await page.getByRole("button", { name: "Close run" }).click();
  await expect(open).toBeVisible();
  await expect(page.locator('iframe[title="Brooklyn Run"]')).toHaveCount(0);
});
