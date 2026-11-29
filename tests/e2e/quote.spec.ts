import { expect, mockDatabase, test } from "./fixtures";

const shot = (name: string) => ({ path: `test-results/screens/${name}.png`, fullPage: true });

test("a driver quotes Borough Park to JFK in three taps and adds trip options", async ({ mocked: page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Quote", level: 1 })).toBeVisible();
  await page.screenshot(shot("01-quote-empty"));

  await page.getByRole("button", { name: /Pickup/ }).click();
  const sheet = page.getByRole("dialog", { name: "Pickup" });
  await expect(sheet.getByText("Fare sheet bases")).toBeVisible();
  await page.screenshot(shot("02-pickup-sheet"));
  await sheet.getByRole("button", { name: "Borough Park" }).click();

  const dropoff = page.getByRole("dialog", { name: "Drop-off" });
  await expect(dropoff.getByRole("heading", { name: "Airports" })).toBeVisible();
  await expect(dropoff.getByRole("button", { name: /JFK\s*\$85/ })).toBeVisible();
  await page.screenshot(shot("03-dropoff-sheet"));
  await dropoff.getByRole("button", { name: /JFK/ }).click();

  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$85");
  await expect(price).toContainText("One way · fare sheet");
  await page.screenshot(shot("04-price"));

  await page.getByRole("switch", { name: "Round trip" }).check();
  await expect(price).toContainText("$130");
  await page.getByRole("switch", { name: /Mini van/ }).check();
  await expect(price).toContainText("$145");
  await expect(page).toHaveURL(/trip=round/);
  await expect(page).toHaveURL(/mv=1/);
  await page.screenshot(shot("05-price-options"));
});

test("links sent before the rewrite open the same price, through everyday names", async ({ mocked: page }) => {
  await page.goto("/?f=Boro%20Park&t=JFK%20Airport&trip=round&mv=1");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$145");
  await expect(page.getByRole("switch", { name: /Mini van/ })).toBeChecked();
});

test("swapping the stops keeps the round trip", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=JFK&trip=round");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$130");
  await page.getByRole("button", { name: "Swap pickup and drop-off" }).click();
  await expect(price).toContainText("JFK → Borough Park");
  await expect(price).toContainText("$130");
  await expect(page.getByRole("switch", { name: "Round trip" })).toBeChecked();
});

test("zone links open the Flatbush grid price", async ({ mocked: page }) => {
  await page.goto("/?gf=Borough%20Park&gr=34%2C%2035%2C%20Flatbush%20av.&gc=S%2FT");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$35");
  await page.screenshot(shot("06-zone"));
});

test("a route with no sheet price says so", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=Nowhere");
  await expect(page.getByText("Not on the fare sheet yet")).toBeVisible();
});

test("prices saved on the phone still work with no signal", async ({ page }) => {
  await mockDatabase(page);
  await page.goto("/?f=Monsey&t=Williamsburg");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$150");
  // The fare sheet is saved on the phone right after it loads.
  await page.waitForFunction(() => localStorage.getItem("fl2-query-cache")?.includes("Williamsburg"), undefined, { timeout: 2000 });
  const before = await page.evaluate(() => localStorage.getItem("fl2-query-cache")?.slice(0, 160));
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("**/rest/v1/**", route => route.abort("internetdisconnected"));
  const logs: string[] = [];
  page.on("console", message => logs.push(message.type() + ": " + message.text()));
  page.on("pageerror", error => logs.push("pageerror: " + error.message));
  await page.reload();
  try {
    await expect(page.getByRole("region", { name: "Price" })).toContainText("$150");
  } finally {
    // Printed into the CI log when the check fails, since report files can't always be fetched.
    const saved = await page.evaluate(() => {
      const raw = localStorage.getItem("fl2-query-cache");
      if (!raw) return null;
      const client = JSON.parse(raw) as { buster: string; timestamp: number; clientState: { queries: { queryHash: string; state: { status: string; dataUpdatedAt: number } }[] } };
      return { now: Date.now(), buster: client.buster, timestamp: client.timestamp, queries: client.clientState.queries.map(query => [query.queryHash, query.state.status, query.state.dataUpdatedAt]) };
    });
    console.log("offline reload:", JSON.stringify({ before, saved, text: await page.locator("body").innerText(), logs: logs.filter(line => !line.includes("Web Inspector")) }));
  }
});

test("the screen reads well in dark mode", async ({ mocked: page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
  await page.screenshot(shot("07-price-dark"));
});
