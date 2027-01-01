import { choose, expect, mockDatabase, test, typePrice } from "./fixtures";
import { polylineOf } from "../unit/polylineOf";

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
  // No maps key in tests, so the fare sheet stands in for the calculated price.
  await expect(price).toContainText("$85");
  await expect(price).toContainText("Sheet · One way");
  await page.screenshot(shot("04-price"));

  await page.getByRole("switch", { name: "Return" }).check();
  await expect(price).toContainText("$130");
  await page.getByRole("button", { name: "Add Minivan / SUV (8 passenger)" }).click();
  await expect(price).toContainText("$145");
  await expect(page).toHaveURL(/trip=round/);
  await expect(page).toHaveURL(/mv=1/);
  await page.screenshot(shot("05-price-options"));
});

test("late night adds the sheet's 10% an hour to the price", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$85");
  await expect(page.getByRole("button", { name: /^Late night\s*Set/ })).toBeVisible();
  await page.getByRole("button", { name: /^Late night/ }).click();
  await page.getByRole("dialog", { name: "Late night" }).getByRole("button", { name: "12 AM · +20%" }).click();
  await expect(price).toContainText("$102");
  await expect(page.getByRole("button", { name: /^Late night\s*12 AM · \+20%/ })).toBeVisible();
  await page.screenshot(shot("08-late-night"));
  await page.getByRole("button", { name: /^Late night/ }).click();
  await page.getByRole("dialog", { name: "Late night" }).getByRole("button", { name: "None" }).click();
  await expect(price).toContainText("$85");
});

test("a price worked out by the formula says so", async ({ mocked: page }) => {
  await page.goto("/?f=Monroe&t=Greenpoint");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$290");
  await expect(price).toContainText("Calculated · One way");
});

test("links sent before the rewrite open the same price, through everyday names", async ({ mocked: page }) => {
  await page.goto("/?f=Boro%20Park&t=JFK%20Airport&trip=round&mv=1");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$145");
  await expect(page.getByRole("button", { name: "Remove Minivan / SUV (8 passenger)" })).toBeVisible();
});

test("swapping the stops keeps the round trip", async ({ mocked: page }) => {
  await page.goto("/?f=Borough%20Park&t=JFK&trip=round");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$130");
  await page.getByRole("button", { name: "Swap pickup and drop-off" }).click();
  await expect(page.getByRole("button", { name: /^Pickup\s*JFK/ })).toBeVisible();
  await expect(price).toContainText("$130");
  await expect(page.getByRole("switch", { name: "Return" })).toBeChecked();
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
  await expect(price).toContainText("Calculated · One way");
  expect(asked[0]).toEqual({ from: "1300 50th St, Brooklyn, NY", to: "27 Main St, Monsey, NY" });
  await page.screenshot(shot("07-calculated"));

  await page.getByRole("switch", { name: "Return" }).check();
  await expect(price).toContainText("$280");
  await expect(page).toHaveURL(/trip=round/);
  // The minivan addition is there on an address-to-address trip too.
  await page.getByRole("button", { name: "Add Minivan / SUV (8 passenger)" }).click();
  await expect(price).toContainText("$303");
});

test("with the maps answering, a sheet route is priced by the formula, with the sheet's price a tap away", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 20.6, minutes: 48, tolls: 0 } }));
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  // $59.14 + 20.6 mi × $2.35, to the nearest $5.
  await expect(price).toContainText("$110");
  await expect(price).toContainText("Calculated · One way");
  // The price in use is never a row; the other one is.
  await expect(price.getByRole("button", { name: /^Calculated/ })).toHaveCount(0);
  await price.getByRole("button", { name: /^Sheet\s*\$85/ }).click();
  await expect(price).toContainText("Sheet · One way");
  await expect(price.getByRole("button", { name: /^Sheet/ })).toHaveCount(0);
  await expect(price.getByRole("button", { name: /^Calculated\s*\$110/ })).toBeVisible();
  // Add-ons carry over, and each row counts them.
  await page.getByRole("switch", { name: "Return" }).check();
  await expect(price).toContainText("$130");
  await price.getByRole("button", { name: /^Calculated\s*\$165/ }).click();
  await expect(price).toContainText("Calculated · Return");
});

test("a sheet price printed as a range is a row as printed", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 4, minutes: 20, tolls: 0 } }));
  await page.goto("/?f=Borough%20Park&t=Bensonhurst");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("Calculated · One way");
  await expect(price.getByRole("button", { name: /^Sheet\s*\$20\D+24/ })).toBeVisible();
});

test("a typed price is for this quote, with the calculated price a tap away under it", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 20.6, minutes: 48, tolls: 0 } }));
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$110");
  await typePrice(page, "95");
  await expect(price).toContainText("$95");
  await expect(price).toContainText("This quote · One way");
  // Signed out, there's nowhere to save it: it's for this quote and its link.
  await expect(price.getByRole("button", { name: /^Save for/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
  await page.screenshot(shot("08b-typed-price"));
  await price.getByRole("button", { name: /^Calculated\s*\$110/ }).click();
  await expect(price).toContainText("$110");
  await expect(price).toContainText("Calculated · One way");
});

test("a calculated price lists its parts, and each is typed over in place", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 39.6, minutes: 50, tolls: 9, tolls_out: 4.5, tolls_back: 4.5 } }));
  await page.goto("/?f=" + encodeURIComponent("1 Main St, Monsey, NY") + "&t=" + encodeURIComponent("1 Broad St, Newark, NJ") + "&mv=1");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$170");
  for (const part of ["Base$59.14", "39.6 mi×$2.35$93.06", "$4.50", "Minivan / SUV (8 passenger)$15", "Rounding−$1.70"]) await expect(price).toContainText(part);
  // Signed out, there's no take-home or cost anywhere on it.
  await expect(price).toContainText("Calculated · One way");
  await expect(price).not.toContainText(/Take-home|Gas|Car/);
  await page.screenshot(shot("07d-price-parts"));

  await price.getByRole("button", { name: /^Per mile \$2\.35/ }).click();
  await price.getByRole("textbox", { name: "Per mile" }).fill("1.6");
  // $59.14 + 39.6 × $1.60 + $4.50, to the nearest $5, and $15.
  await expect(price).toContainText("$140");
  await expect(price).toContainText("Rounding−$2");
  await expect(price).toContainText("This quote · One way");
  await price.getByRole("textbox", { name: "Per mile" }).press("Enter");
  await price.getByRole("button", { name: /^Calculated\s*\$170/ }).click();
  await expect(price).toContainText("$2.35$93.06");
  await expect(price.getByRole("button", { name: /^Calculated/ })).toHaveCount(0);

  // The tolls count one way or both, or what's typed.
  await choose(page, "Tolls", /^Both ways/);
  await expect(price).toContainText("$175");
  await price.getByRole("button", { name: /^Tolls \$9/ }).click();
  await price.getByRole("textbox", { name: "Tolls" }).fill("30");
  await expect(price).toContainText("$195");
  await choose(page, "Tolls", /^One way/);
  await expect(price).toContainText("$170");

  // The van comes off its own line, and back.
  await price.getByRole("button", { name: "Remove Minivan / SUV (8 passenger)" }).click();
  await expect(price).toContainText("$155");
  await expect(page).not.toHaveURL(/mv=1/);
  await price.getByRole("button", { name: "Add Minivan / SUV (8 passenger)" }).click();
  await price.getByRole("button", { name: /^Minivan \/ SUV \(8 passenger\) \$15/ }).click();
  await price.getByRole("textbox", { name: "Minivan / SUV (8 passenger)" }).fill("25");
  await expect(price).toContainText("$180");
});

test("a Borough Park trip takes its area's rates, tolls in them, with the area switched beside Base", async ({ mocked: page }) => {
  // The kept drive's road says where its ends are: Borough Park, and Pomona.
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 48.5, minutes: 86, tolls: 29.71, tolls_out: 7.46, tolls_back: 22.25, polyline: polylineOf([[40.63503, -73.99212], [41.19118, -74.05666]]) } }));
  await page.goto("/?f=" + encodeURIComponent("1300 50th St, Brooklyn, NY") + "&t=" + encodeURIComponent("27 Main St, Pomona, NY"));
  const price = page.getByRole("region", { name: "Price" });
  // $85 + 48.5 mi × $2.25, to the nearest $5.
  await expect(price).toContainText("$195");
  for (const part of ["BaseNew Jersey, upstate", "$85", "48.5 mi×$2.25$109.13", "TollsIncluded", "Rounding$0.87"]) await expect(price).toContainText(part);
  await expect(price.getByRole("button", { name: /^Tolls/ })).toHaveCount(0);
  await page.screenshot(shot("07f-area"));

  // 1.5 times, less $20.
  await page.getByRole("switch", { name: "Return" }).check();
  await expect(price).toContainText("$275");
  await page.getByRole("switch", { name: "Return" }).uncheck();

  await choose(page, "Area", "Manhattan, north");
  // $45 + 48.5 mi × $3.50.
  await expect(price).toContainText("$215");
  // Every other town's rates have the tolls on top: $59.14 + 48.5 mi × $2.35 + $7.46.
  await choose(page, "Area", "Every other town");
  await expect(price).toContainText("$180");
  await expect(price).toContainText("$59.14");
  await expect(price.getByRole("button", { name: /^Tolls, One way/ })).toBeVisible();
});

test("a ride inside Borough Park quotes the sheet's Local price, with the calculated one a tap away", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 1.2, minutes: 8, tolls: 0, tolls_out: 0, tolls_back: 0, polyline: polylineOf([[40.634, -73.9915], [40.6397, -73.9986]]) } }));
  await page.goto("/?f=" + encodeURIComponent("1300 50th St, Brooklyn, NY") + "&t=" + encodeURIComponent("4802 10th Ave, Brooklyn, NY"));
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("Sheet · One way");
  await expect(price).toContainText("$15");
  await expect(price.getByRole("button", { name: /^Calculated\s*\$10/ })).toBeVisible();
  await page.getByRole("button", { name: "Add Minivan / SUV (8 passenger)" }).click();
  await expect(price).toContainText("$20");
  await page.screenshot(shot("07g-local"));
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

test("Google is only asked on a press of Get price, which shows the price it found", async ({ mocked: page }) => {
  const asked: unknown[] = [];
  await page.route("**/functions/v1/directions", async route => {
    const body = route.request().postDataJSON() as { ask?: boolean };
    asked.push(body);
    await route.fulfill({ json: body.ask ? { miles: 15.6, minutes: 30, tolls: 14.92 } : { none: true, ready: true } });
  });
  await page.goto("/?f=LaGuardia&t=" + encodeURIComponent("Riverdale / Bronx"));
  const getPrice = page.getByRole("button", { name: /Calculated\s*Get price/ });
  await expect(getPrice).toBeVisible();
  expect(asked.every(body => !(body as { ask?: boolean }).ask)).toBe(true);
  await page.screenshot(shot("07a-get-price"));
  await getPrice.click();
  const price = page.getByRole("region", { name: "Price" });
  // 15.6 mi is out of town: $59.14 + 15.6 × $2.35 + $14.92 tolls, to the nearest $5.
  await expect(price).toContainText("$110");
  await expect(price).toContainText("Calculated · One way");
  expect(asked.filter(body => (body as { ask?: boolean }).ask)).toHaveLength(1);
  await page.screenshot(shot("07b-got-price"));
});

test("a route Google can't find says Not found, in red, and keeps the sheet price", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", async route => {
    const body = route.request().postDataJSON() as { ask?: boolean };
    await route.fulfill(body.ask ? { status: 404, json: { error: "not found" } } : { json: { none: true, ready: true } });
  });
  await page.goto("/?f=Monsey&t=Williamsburg");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$150");
  await expect(price).toContainText("Sheet · One way");
  await price.getByRole("button", { name: /Calculated\s*Get price/ }).click();
  await expect(price.getByText("Not found")).toBeVisible();
  await expect(price.getByText("Not found")).toHaveClass(/text-red/);
  await expect(price).toContainText("$150");
  await page.screenshot(shot("07c-not-found"));
});

test("with no key or no pinned places there's no Get price, and Google isn't asked", async ({ mocked: page }) => {
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { none: true, ready: false } }));
  await page.goto("/?f=Monsey&t=Williamsburg");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$150");
  await expect(page.getByText("Get price")).toHaveCount(0);
});

test("prices saved on the phone still work with no signal", async ({ page }) => {
  await mockDatabase(page);
  await page.goto("/?f=Monsey&t=Williamsburg");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$150");
  // The fare sheet is saved on the phone right after it loads.
  await page.waitForFunction(() => localStorage.getItem("fl2-query-cache")?.includes("Williamsburg"), undefined, { timeout: 2000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("**/rest/v1/**", route => route.abort("internetdisconnected"));
  await page.route("**/functions/v1/**", route => route.abort("internetdisconnected"));
  await page.reload();
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$150");
});

test("the screen reads well in dark mode", async ({ mocked: page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/?f=Borough%20Park&t=JFK");
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$85");
  await page.screenshot(shot("07-price-dark"));
});
