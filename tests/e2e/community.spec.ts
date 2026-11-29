import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Open community votes and everything the app sends about them. All rows here are made up. */
async function mockCommunity(page: Page, open: { id: number; fare_id: number; new_price: string; votes: number }[] = []) {
  const sent: { path: string; body: unknown }[] = [];
  const proposals = open.map(p => ({ ...p, new_round_trip: null, status: "open", fare: { from_place: "Borough Park", to_place: "JFK", price: "$85.00", round_trip: "$130.00" } }));
  await page.route("**/rest/v1/proposals**", async route => {
    if (route.request().method() === "GET") return route.fulfill({ json: proposals });
    sent.push({ path: "proposals", body: route.request().postDataJSON() });
    return route.fulfill({ status: 201, body: "" });
  });
  await page.route("**/rest/v1/rpc/cast_vote", async route => {
    const body = route.request().postDataJSON() as { p_proposal_id: number; p_value: number };
    sent.push({ path: "cast_vote", body });
    const proposal = proposals.find(p => p.id === body.p_proposal_id);
    if (proposal) proposal.votes += body.p_value;
    return route.fulfill({ json: proposal?.votes ?? 0 });
  });
  await page.route("**/rest/v1/fares**", async route => {
    if (route.request().method() !== "POST") return route.fallback();
    sent.push({ path: "fares", body: route.request().postDataJSON() });
    return route.fulfill({ status: 201, body: "" });
  });
  return sent;
}

test("a driver suggests a new price for a sheet route", async ({ mocked: page }) => {
  const sent = await mockCommunity(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  await page.getByRole("button", { name: "Suggest a price" }).click();
  const sheet = page.getByRole("dialog", { name: "Suggest a price" });
  await sheet.getByLabel("New one-way price").fill("90");
  await sheet.getByRole("button", { name: "Post" }).click();
  await expect.poll(() => sent).toEqual([{ path: "proposals", body: expect.objectContaining({ fare_id: 1, new_price: expect.stringContaining("90") }) }]);
});

test("a driver votes on an open change, and the same vote again takes it back", async ({ mocked: page }) => {
  const sent = await mockCommunity(page, [{ id: 7, fare_id: 1, new_price: "$90.00", votes: 3 }]);
  await page.goto("/?f=Borough%20Park&t=JFK");
  await page.getByRole("button", { name: /Price vote/ }).click();
  const sheet = page.getByRole("dialog", { name: "Suggest a price" });
  const agree = sheet.getByRole("button", { name: "Agree", exact: true });
  await agree.click();
  await expect(agree).toHaveAttribute("aria-pressed", "true");
  await expect(sheet).toContainText("4 of 10");
  await agree.click();
  await expect(agree).toHaveAttribute("aria-pressed", "false");
  const votes = () => sent.filter(entry => entry.path === "cast_vote").map(entry => (entry.body as { p_value: number }).p_value);
  await expect.poll(votes).toEqual([1, 0]);
  const voter = await page.evaluate(() => localStorage.getItem("fl_voter"));
  expect(voter).toMatch(/^v-[a-z0-9]{8,40}$/);
});

test("a route the sheet doesn't have gets a community price", async ({ mocked: page }) => {
  const sent = await mockCommunity(page);
  await page.goto("/?f=Borough%20Park&t=Nowhere");
  await page.getByRole("button", { name: "Add this price" }).click();
  const sheet = page.getByRole("dialog", { name: "Add this price" });
  await sheet.getByLabel("One-way price").fill("120");
  await sheet.getByRole("button", { name: "Publish" }).click();
  await expect.poll(() => sent).toEqual([{
    path: "fares",
    body: expect.objectContaining({ from_place: "Borough Park", to_place: "Nowhere", origin: "community", price: expect.stringContaining("120") }),
  }]);
});
