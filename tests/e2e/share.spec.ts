import { captureShareSheet, expect, mockDatabase, test, typePrice } from "./fixtures";

const shot = (name: string) => ({ path: `test-results/screens/${name}.png`, fullPage: true });

test("a driver types a price, adds waiting and a toll, and shares it in one tap", async ({ page }) => {
  const saved = await mockDatabase(page);
  const sharedUrls = await captureShareSheet(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$85");

  await typePrice(page, "90");
  await page.getByRole("button", { name: /^Waiting\s*Set/ }).click();
  const waiting = page.getByRole("dialog", { name: "Waiting" });
  await waiting.getByLabel("Rate per hour").fill("40");
  await waiting.getByRole("button", { name: "More hours" }).click();
  await waiting.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: /^Other charge\s*Add/ }).click();
  const charges = page.getByRole("dialog", { name: "Other charges" });
  await charges.getByLabel("Charge 1 name").fill("Toll");
  await charges.getByLabel("Charge 1 amount").fill("7");
  await charges.getByRole("button", { name: "Done" }).click();
  await expect(price).toContainText("$157");
  await expect(price).toContainText("Wait (1.5 hr × $40/hr)");
  await expect(price).toContainText("This quote$90");
  await expect(price).toContainText("This quote · One way");
  await expect(page.getByRole("button", { name: /^Waiting\s*\$40\/hr × 1\.5/ })).toBeVisible();
  await page.screenshot(shot("10-add-ons"));

  await page.getByRole("button", { name: "Share" }).click();
  await expect.poll(sharedUrls).toHaveLength(1);
  const [share] = await sharedUrls();
  const url = share?.url;
  const code = /\/s\/v([a-f0-9]{32})$/.exec(url ?? "")?.[1];
  expect(code).toBeTruthy();
  // The share carries the fare as text too — just the price and the car.
  expect(share?.text).toBe("$157");
  // The driver's own price is shared as theirs, with no sheet price behind it. Its add-ons go with it, named,
  // though the driver didn't list them on the link.
  expect(saved.get(code ?? "")).toEqual({
    from: "Borough Park", to: "JFK", round: false, amount: "$157", showLines: false, basis: { source: "custom" },
    lines: [{ label: "Base fare", amount: 90 }, { label: "Wait (1.5 hr × $40/hr)", amount: 60 }, { label: "Toll", amount: 7 }],
  });

  // The rider sees the total; the breakdown names each add-on.
  await page.goto("/?view=shared&code=" + (code ?? ""));
  const shared = page.getByRole("region", { name: "Price" });
  await expect(shared).toContainText("$157");
  await expect(shared).not.toContainText("Toll");
  await page.getByRole("button", { name: "Price breakdown" }).click();
  const breakdown = page.getByRole("dialog", { name: "Breakdown" });
  await expect(breakdown).toContainText("Wait (1.5 hr × $40/hr)$60");
  await expect(breakdown).toContainText("Toll$7");
  await expect(breakdown).toContainText("Total$157");
});

test("the rider's link shows the fare and offers their own quote", async ({ page }) => {
  const saved = await mockDatabase(page);
  const code = "0123456789abcdef0123456789abcdef";
  saved.set(code, { from: "Borough Park", to: "JFK", round: true, amount: "$145", lines: [{ label: "Base fare", amount: 130 }, { label: "Mini van", amount: 15 }] });
  await page.goto("/?view=shared&code=" + code);
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$145");
  await expect(price).toContainText("Round trip");
  await expect(price).toContainText("Minivan / SUV (8 passenger)");
  await page.screenshot(shot("11-shared-fare"));

  await page.getByRole("button", { name: "Get your own quote" }).click();
  await expect(page).toHaveURL(/f=Borough\+Park&t=JFK&trip=round/);
  await expect(page.getByRole("region", { name: "Price" })).toContainText("$130");
});

test("a link that was never saved says so", async ({ mocked: page }) => {
  await page.goto("/?view=shared&code=ffffffffffffffffffffffffffffffff");
  await expect(page.getByText("Fare not found")).toBeVisible();
});

test("the same live rental report URL shows a changed fare after reopening", async ({ mocked: page }) => {
  const code = "ae".repeat(16);
  let fare = 120;
  await page.route("**/api/report?**", async route => {
    expect(new URL(route.request().url()).searchParams.get("code")).toBe(code);
    await route.fulfill({ json: {
      v: 1, live: true, made: "2026-12-14T17:00:00.000Z", title: "Nov 23 – Dec 20, 2026 · Test customer",
      start: "2026-11-23", end: "2026-12-20", single: false, takeHome: fare, gross: fare,
      costs: 0, car: 0, hours: 1, planned: null, estimated: false, flags: [],
      collect: [], money: null, costLines: [], rental: null, receipts: null, rows: [],
    } });
  });
  const url = "/report/" + code;
  await page.goto(url);
  await expect(page.getByText(/^Updated Dec 14/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Take-home" })).toContainText("of $120");
  fare = 175;
  await page.reload();
  await expect(page.getByRole("region", { name: "Take-home" })).toContainText("of $175");
  await expect(page).toHaveURL(url);
});

test("a calculated price can go out with its formula, and goes out without it unless the switch is on", async ({ page }) => {
  const saved = await mockDatabase(page);
  const sharedUrls = await captureShareSheet(page);
  await page.route("**/functions/v1/directions", route => route.fulfill({ json: { miles: 42.5, minutes: 66, tolls: 26.17 } }));
  await page.goto("/?f=" + encodeURIComponent("1300 50th St, Brooklyn, NY") + "&t=" + encodeURIComponent("27 Main St, Monsey, NY"));
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("Calculated · One way");
  await expect(price).toContainText("$185");
  const breakdown = page.getByRole("switch", { name: "Breakdown on link" });
  await expect(breakdown).not.toBeChecked();

  // Off: the link carries the total alone.
  await page.getByRole("button", { name: "Share" }).click();
  await expect.poll(sharedUrls).toHaveLength(1);
  const plainCode = /\/s\/v([a-f0-9]{32})$/.exec((await sharedUrls())[0]?.url ?? "")?.[1] ?? "";
  await expect.poll(() => saved.get(plainCode)).toMatchObject({ amount: "$185", showLines: false });
  expect(saved.get(plainCode)).not.toHaveProperty("showFormula");

  // On: the formula goes with it.
  await breakdown.check();
  await page.getByRole("button", { name: "Share" }).click();
  await expect.poll(sharedUrls).toHaveLength(2);
  const code = /\/s\/v([a-f0-9]{32})$/.exec((await sharedUrls())[1]?.url ?? "")?.[1] ?? "";
  await expect.poll(() => saved.get(code)).toMatchObject({
    amount: "$185", showLines: true, showFormula: true,
    basis: { source: "formula", oneWay: 185, miles: 42.5, minutes: 66, tolls: 26.17 },
  });

  await page.goto("/?view=shared&code=" + code);
  const shared = page.getByRole("region", { name: "Price" });
  await expect(shared).toContainText("$185");
  await expect(shared).toContainText("Base$59.14");
  await expect(shared).toContainText("42.5 mi × $2.35$99.88");
  await expect(shared).toContainText("Tolls$26.17");
  await expect(shared).toContainText("Rounding−$0.19");
  await expect(shared).toContainText("One way$185");
  await page.screenshot({ path: "test-results/screens/13-shared-formula.png", fullPage: true });

  await page.goto("/?view=shared&code=" + plainCode);
  await expect(page.getByRole("region", { name: "Price" })).not.toContainText("mi ×");
});
