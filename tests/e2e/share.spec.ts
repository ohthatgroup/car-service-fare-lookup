import { captureShareSheet, expect, mockDatabase, more, test } from "./fixtures";

const shot = (name: string) => ({ path: `test-results/screens/${name}.png`, fullPage: true });

test("a driver adjusts the price, adds waiting and a toll, and shares it in one tap", async ({ page }) => {
  const saved = await mockDatabase(page);
  const sharedUrls = await captureShareSheet(page);
  await page.goto("/?f=Borough%20Park&t=JFK");
  const price = page.getByRole("region", { name: "Price" });
  await expect(price).toContainText("$85");

  await more(page, "Adjust price");
  const sheet = page.getByRole("dialog", { name: "Adjust price" });
  await sheet.getByLabel("One way").fill("90");
  await sheet.getByRole("button", { name: /^Extra charges/ }).click();
  const options = page.getByRole("dialog", { name: "Extra charges" });
  await options.getByRole("button", { name: /^Waiting/ }).click();
  await sheet.getByLabel("Rate per hour").fill("40");
  await sheet.getByRole("button", { name: "More hours" }).click();
  await sheet.getByRole("button", { name: /^Extra charges/ }).click();
  await options.getByRole("button", { name: /^Custom/ }).click();
  await sheet.getByLabel("Charge 1 name").fill("Toll");
  await sheet.getByLabel("Charge 1 amount").fill("7");
  await expect(sheet).toContainText("$157");
  await page.screenshot(shot("10-adjust"));
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(price).toContainText("$157");
  await expect(price).toContainText("Wait (1.5 hr × $40/hr)");
  await expect(price).toContainText("Base fare$90");
  await expect(price).toContainText("One way · your price");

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
