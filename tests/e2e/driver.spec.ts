import fixture from "../fixtures/ledger.json";
import { DRIVER_ID, emptyLedger, expect, mockDatabase, signInAs, signInAsOwner, test, type Ledger } from "./fixtures";

test("someone signed out is offered an account of their own in About these prices", async ({ mocked: page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
  await page.getByRole("button", { name: "About these prices" }).click();
  const card = page.getByRole("dialog", { name: "About these prices" }).getByRole("region", { name: "Your own account" });
  await expect(card).toContainText("Jobs, drives and earnings, private to you.");
  await expect(card.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});

test("another driver gets their own Today and Settings, and connects their own Aximote", async ({ page }) => {
  const ledger = emptyLedger();
  await mockDatabase(page, new Map(), ledger);
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  let connected = false;
  const asked: string[] = [];
  const sent: unknown[] = [];
  await page.route("**/api/aximote**", async route => {
    const request = route.request();
    asked.push(request.method() + " " + new URL(request.url()).search);
    if (request.method() === "POST") {
      sent.push(request.postDataJSON());
      connected = true;
      await route.fulfill({ json: { connected: true } });
    } else if (new URL(request.url()).searchParams.has("status")) {
      await route.fulfill({ json: { connected, saved: connected } });
    } else {
      await route.fulfill({ json: { trips: [] } });
    }
  });

  await page.goto("/dashboard");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  // The driver reads only their own rows, and the app asks for nobody else's.
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page.getByRole("button", { name: "Rides and runs" })).toHaveCount(0);
  await page.getByRole("button", { name: "Pricing" }).click();
  await expect(page.getByText("Community changes")).toHaveCount(0);
  await page.getByRole("dialog", { name: "Pricing" }).getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Connections" }).click();
  const aximote = page.getByRole("button", { name: /^Aximote/ });
  await expect(aximote).toContainText("Connect");
  // No drives are asked for before Aximote is connected.
  expect(asked.filter(call => call.includes("since"))).toEqual([]);

  await aximote.click();
  const sheet = page.getByRole("dialog", { name: "Aximote" });
  await sheet.getByLabel("API key").fill("synthetic-key-0123456789abcdef");
  await sheet.getByRole("button", { name: "Connect" }).click();
  await expect(sheet).toHaveCount(0);
  expect(sent).toEqual([{ apiKey: "synthetic-key-0123456789abcdef" }]);
  await expect(aximote).toContainText("Connected");
});

test("the owner keeps community changes, and connects their own Aximote key like any driver", async ({ page }) => {
  const ledger: Ledger = {
    tables: {
      calc_configs: [{ config: { gasPrice: 3.5, mpg: 12.6 }, updated_at: "2026-11-20T10:00:00Z" }], calc_trips: [],
      fl2_rentals: structuredClone(fixture.rentals), fl2_jobs: [], fl2_segments: [], fl2_expenses: [], fl2_fuel_purchases: [],
      fl2_fuel_allocations: [], fl2_payments: [],
    },
    writes: [],
  };
  await mockDatabase(page, new Map(), ledger);
  await signInAsOwner(page);
  // Nothing is saved in Settings yet, so no drives come in.
  let saved = false;
  await page.route("**/api/aximote**", async route => {
    const request = route.request();
    if (request.method() === "POST") {
      saved = true;
      await route.fulfill({ json: { connected: true } });
    } else if (new URL(request.url()).searchParams.has("status")) {
      await route.fulfill({ json: { connected: saved, saved } });
    } else {
      await route.fulfill({ json: { trips: [] } });
    }
  });
  await page.goto("/settings");
  await page.getByRole("button", { name: "Pricing" }).click();
  await expect(page.getByText("Community changes")).toBeVisible();
  await page.getByRole("dialog", { name: "Pricing" }).getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Connections" }).click();
  const aximote = page.getByRole("button", { name: /^Aximote/ });
  await expect(aximote).toContainText("Connect");
  await expect(aximote).not.toContainText("Connected");
  await aximote.click();
  const sheet = page.getByRole("dialog", { name: "Aximote" });
  await sheet.getByLabel("API key").fill("synthetic-owner-key-0123456789");
  await sheet.getByRole("button", { name: "Connect" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(aximote).toContainText("Connected");
});
