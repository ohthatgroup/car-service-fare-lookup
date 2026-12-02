import { DRIVER_ID, emptyLedger, expect, mockDatabase, signInAs, test } from "./fixtures";

test("a signed-out driver can find, follow, and return from public help", async ({ mocked: page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "About these prices" }).click();
  await page.getByRole("button", { name: "Help Center" }).click();
  await expect(page.getByRole("heading", { name: "Help Center" })).toBeVisible();

  await page.getByRole("link", { name: "Find a price" }).click();
  await expect(page).toHaveURL(/\/help\/get-a-rate$/);
  await expect(page.getByRole("heading", { name: "Find a price" })).toBeVisible();
  await page.getByRole("link", { name: "Send a price" }).click();
  await expect(page.getByRole("heading", { name: "Send a price" })).toBeVisible();

  await page.getByRole("link", { name: "All help topics" }).click();
  await page.getByRole("link", { name: "Quote", exact: true }).click();
  await expect(page.getByRole("button", { name: /Pickup/ })).toBeVisible();
});

test("all public help topics work as direct links", async ({ mocked: page }) => {
  await page.goto("/help");
  const topics = await page.getByRole("link").evaluateAll(links =>
    links.map(link => link.getAttribute("href") ?? "").filter(href => href.startsWith("/help/")),
  );
  expect(topics).toHaveLength(11);
  for (const path of topics) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "All help topics" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Help topic unavailable" })).toHaveCount(0);
  }
  await page.goto("/help/unknown-topic");
  await expect(page.getByRole("heading", { name: "Help topic unavailable" })).toBeVisible();
  await page.getByRole("link", { name: "All help topics" }).click();
  await expect(page.getByRole("heading", { name: "Help Center" })).toBeVisible();
});

test("a signed-in driver can open help from Settings", async ({ page }) => {
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  await page.goto("/settings");
  await page.getByRole("button", { name: "Help Center" }).click();
  await expect(page.getByRole("heading", { name: "Help Center" })).toBeVisible();
});

test("a driver can get help directly from a route with no price", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=Nowhere");
  await page.getByRole("link", { name: "Find a missing price" }).click();
  await expect(page.getByRole("heading", { name: "The app says No price" })).toBeVisible();
});
