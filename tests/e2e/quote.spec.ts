import { expect, mockDatabase, test } from "./fixtures";

const shot = (name: string) => ({ path: `test-results/screens/${name}.png`, fullPage: true });

test("a driver quotes Borough Park to JFK in three taps and adds trip options", async ({ mocked: page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "FareLookup", level: 1 })).toBeVisible();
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
  await page.getByRole("switch", { name: /Minivan \/ SUV/ }).check();
  await expect(price).toContainText("$145");
  await expect(page).toHaveURL(/trip=round/);
  await expect(page).toHaveURL(/mv=1/);
  await page.screenshot(shot("05-price-options"));
});

test("late night adds the sheet's 10% an hour to the price", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$85");
  await page.getByRole("combobox", { name: "Late night" }).selectOption({ label: "12 AM · +20%" });
  await expect(price).toContainText("$102");
  await page.screenshot(shot("08-late-night"));
  await page.getByRole("combobox", { name: "Late night" }).selectOption({ label: "Off" });
  await expect(price).toContainText("$85");
});

test("a price worked out by the formula says so", async ({ mocked: page }) => {
  await page.goto("/?f=Monroe&t=Greenpoint");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$290");
  await expect(price).toContainText("One way · formula");
});

test("links sent before the rewrite open the same price, through everyday names", async ({ mocked: page }) => {
  await page.goto("/?f=Boro%20Park&t=JFK%20Airport&trip=round&mv=1");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$145");
  await expect(page.getByRole("switch", { name: /Minivan \/ SUV/ })).toBeChecked();
});

test("swapping the stops keeps the round trip", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=JFK&trip=round");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$130");
  await page.getByRole("button", { name: "Swap pickup and drop-off" }).click();
  await expect(page.getByRole("button", { name: /^Pickup\s*JFK/ })).toBeVisible();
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
  await expect(page.getByText("Borough Park → Nowhere").first()).toBeVisible();
  await expect(page.getByText("No price")).toBeVisible();
});

test("any two addresses get a calculated price from Google's miles, minutes and tolls", async ({ mocked: page }) => {
  const asked: unknown[] = [];
  await page.route("**/functions/v1/directions", async route => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { miles: 42.5, minutes: 66, tolls: 26.17 } });
  });
  await page.goto("/?f=" + encodeURIComponent("1300 50th St, Brooklyn, NY") + "&t=" + encodeURIComponent("27 Main St, Monsey, NY"));
  const price = page.getByRole("region", { name: "Price" });
  // $59.14 base + 42.5 mi × $2.35 + $26.17 tolls, to the nearest $5.
  await expect(price).toContainText("$185");
  await expect(price).toContainText("One way · calculated");
  expect(asked[0]).toEqual({ from: "1300 50th St, Brooklyn, NY", to: "27 Main St, Monsey, NY" });
  await page.screenshot(shot("07-calculated"));

  await page.getByRole("switch", { name: "Round trip" }).check();
  await expect(price).toContainText("$280");
  await expect(page).toHaveURL(/trip=round/);
  // The minivan addition is there on an address-to-address trip too.
  await page.getByRole("switch", { name: /Minivan \/ SUV/ }).check();
  await expect(price).toContainText("$303");
});

test("a sheet route offers the calculated price beside the sheet's", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 20.6, minutes: 48, tolls: 0 } }));
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$85");
  await price.getByRole("button", { name: /^Price,/ }).click();
  // $59.14 + 20.6 mi × $2.35, to the nearest $5.
  await page.getByRole("menuitemradio", { name: "Calculated · $110" }).click();
  await expect(price).toContainText("$110");
  await expect(price).toContainText("One way · calculated");
});

test("View map shows the quoted trip's road, miles, drive and tolls", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route =>
    route.fulfill({ json: { miles: 42.5, minutes: 66, tolls: 26.17, polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" } }));
  await page.goto("/?f=" + encodeURIComponent("1300 50th St, Brooklyn, NY") + "&t=" + encodeURIComponent("27 Main St, Monsey, NY"));
  await page.getByRole("region", { name: "Price" }).getByRole("button", { name: "View map" }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await expect(map).toContainText("42.5 mi");
  await expect(map).toContainText("1 hr 6 min");
  await expect(map).toContainText("$26.17");
  await page.screenshot({ path: "test-results/screens/09-view-map.png", fullPage: true });
});

test("a failed drive isn't kept: the calculated price comes once the maps answer", async ({ mocked: page }) => {
  let answer = false;
  await page.route("**/functions/v1/directions", route =>
    answer ? route.fulfill({ json: { miles: 42.5, minutes: 66, tolls: 26.17 } }) : route.fulfill({ status: 503, json: { error: "no maps key" } }));
  await page.goto("/?f=" + encodeURIComponent("1300 50th St, Brooklyn, NY") + "&t=" + encodeURIComponent("27 Main St, Monsey, NY"));
  await expect(page.getByText("No price")).toBeVisible();
  answer = true;
  await page.getByRole("button", { name: "Swap pickup and drop-off" }).click();
  await page.getByRole("button", { name: "Swap pickup and drop-off" }).click();
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$185");
});

test("prices saved on the phone still work with no signal", async ({ page }) => {
  await mockDatabase(page);
  await page.goto("/?f=Monsey&t=Williamsburg");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$150");
  // The fare sheet is saved on the phone right after it loads.
  await page.waitForFunction(() => localStorage.getItem("fl2-query-cache")?.includes("Williamsburg"), undefined, { timeout: 2000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("**/rest/v1/**", route => route.abort("internetdisconnected"));
  await page.reload();
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$150");
});

test("the screen reads well in dark mode", async ({ mocked: page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
  await page.screenshot(shot("07-price-dark"));
});
