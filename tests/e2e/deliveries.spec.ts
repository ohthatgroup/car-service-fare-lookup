import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { DRIVER_ID, emptyLedger, expect, mockDatabase, signInAs, signInAsOwner, test } from "./fixtures";

/** A small JPEG that CI prints for review, like the screen walk's. */
const review = (name: string) => ({ path: `test-results/screens/review/light-${name}.jpg`, type: "jpeg" as const, quality: 80, scale: "css" as const });

// A made-up copy of the first run's page (made-up people and stops), as the owner's private table keeps the real one.
const PAGE = readFileSync("tests/fixtures/delivery-run-sample.html", "utf8");
const AT = (minute: number) => `2026-12-08T17:${String(minute).padStart(2, "0")}:00.000Z`;

type Row = Record<string, unknown>;
/** The delivery tables, answered as the database would, with every write kept. */
type DeliveryDb = { runs: Row[]; marks: Row[]; writes: { table: string; method: string; body: unknown; url: string }[]; offline: boolean; oldRuns: Row[]; marksDown?: boolean; links?: Row[] };

async function deliveryDb(page: Page, db: DeliveryDb) {
  db.links ??= [];
  // A run's link, read as the database function does: no phone numbers.
  await page.route(/\/rest\/v1\/rpc\/fl_get_delivery_link/, async route => {
    const code = (route.request().postDataJSON() as { p_code: string }).p_code;
    const link = db.links?.find(row => row.code === code);
    const run = link && db.runs.find(row => row.id === link.run_id);
    if (!run) return route.fulfill({ json: null });
    const plan = run.plan as { stops: { n: number; label: string; packages: Row[] }[] };
    return route.fulfill({ json: {
      name: run.name, runDate: run.run_date, finishedAt: run.finished_at ?? null,
      stops: plan.stops.map(stop => ({ n: stop.n, label: stop.label, packages: stop.packages.map(item => Object.fromEntries(Object.entries(item).filter(([key]) => key !== "phone"))) })),
      marks: db.marks.filter(mark => mark.run_id === run.id).map(mark => ({ packageId: mark.package_id, status: mark.status, reason: mark.reason ?? null, note: mark.note ?? null, markedAt: mark.marked_at, photo: mark.photo ?? null })),
    } });
  });
  await page.route(/\/rest\/v1\/fl2_delivery_links/, async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET") {
      const runId = (url.searchParams.get("run_id") ?? "").replace(/^eq\./, "");
      if (!runId) {
        // Settings' list, each with its run's name and day.
        return route.fulfill({ json: (db.links ?? []).map(link => {
          const run = db.runs.find(row => row.id === link.run_id);
          return { code: link.code, created_at: link.created_at ?? AT(30), run: run ? { name: run.name, run_date: run.run_date } : null };
        }) });
      }
      const found = db.links?.find(row => row.run_id === runId) ?? null;
      const one = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
      return route.fulfill(one ? (found ? { json: found } : { status: 406, json: { code: "PGRST116", message: "none" } }) : { json: found ? [found] : [] });
    }
    if (request.method() === "DELETE") {
      const code = (url.searchParams.get("code") ?? "").replace(/^eq\./, "");
      db.links = (db.links ?? []).filter(row => row.code !== code);
      return route.fulfill({ status: 204, body: "" });
    }
    db.links?.push(request.postDataJSON() as Row);
    return route.fulfill({ status: 201, body: "" });
  });
  await page.route(/\/rest\/v1\/(fl2_delivery_runs|fl2_delivery_marks|owner_delivery_runs)/, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").pop() ?? "";
    const method = request.method();
    if (db.offline) return route.abort("internetdisconnected");
    if (table === "owner_delivery_runs") return route.fulfill({ json: db.oldRuns });
    if (db.marksDown && table === "fl2_delivery_marks" && method === "GET") return route.fulfill({ status: 400, json: { message: "unreadable" } });
    const rows = table === "fl2_delivery_runs" ? db.runs : db.marks;
    const filters = [...url.searchParams].filter(([, value]) => value.startsWith("eq.")).map(([key, value]) => [key, value.slice(3)] as const);
    const matches = (row: Row) => filters.every(([key, value]) => String(row[key]) === value);
    if (method === "GET") {
      let found = rows.filter(matches);
      if (url.searchParams.get("photo") === "not.is.null") found = found.filter(row => row.photo);
      const one = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object");
      return route.fulfill({ json: one ? (found[0] ?? null) : found.map(row => ({ ...row, has_photo: !!row.photo })) });
    }
    const body = request.postDataJSON() as Row | null;
    db.writes.push({ table, method, body, url: url.search });
    if (method === "DELETE") {
      const keep = rows.filter(row => !matches(row));
      rows.splice(0, rows.length, ...keep);
      return route.fulfill({ status: 204, body: "" });
    }
    if (method === "PATCH") {
      rows.filter(matches).forEach(row => Object.assign(row, body));
      return route.fulfill({ status: 204, body: "" });
    }
    const keys = (url.searchParams.get("on_conflict") ?? "").split(",").filter(key => key && key !== "user_id");
    const same = rows.find(row => keys.length > 0 && keys.every(key => String(row[key]) === String(body?.[key])));
    if (same) {
      if (!(request.headers()["prefer"] ?? "").includes("ignore-duplicates")) Object.assign(same, body);
    } else rows.push({ id: "run-" + (rows.length + 1), finished_at: null, ...body });
    return route.fulfill({ status: 201, body: "" });
  });
}

async function owner(page: Page, db: DeliveryDb, progress?: unknown) {
  await page.clock.setFixedTime(new Date("2026-12-08T17:30:00Z"));
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAsOwner(page);
  await deliveryDb(page, db);
  // Street tiles aren't fetched in tests; where the map can't load, the stops' pins show alone.
  await page.route("**/tiles.openfreemap.org/**", route => route.abort());
  if (progress) {
    await page.addInitScript(value => {
      if (!localStorage.getItem("fl2-legacy-marks:brooklyn-2026-12-08")) localStorage.setItem("brooklyn-run.2026-12-08.v1", value);
    }, JSON.stringify(progress));
  }
}

const freshDb = (): DeliveryDb => ({ runs: [], marks: [], writes: [], offline: false, oldRuns: [{ slug: "brooklyn-2026-12-08", frame_gzip_base64: gzipSync(PAGE).toString("base64") }] });
const stopTitle = (page: Page) => page.getByRole("heading", { level: 1 });

test("the first run comes in with the phone's marks, and the run takes the whole screen", async ({ page }) => {
  const db = freshDb();
  // Stops 1 to 3 were done on the old page, one package not delivered with a note.
  await owner(page, db, { done: [1, 2, 3], outcomes: { 1: { status: "delivered", at: AT(5), note: "" }, 2: { status: "delivered", at: AT(9), note: "" }, 3: { status: "delivered", at: AT(14), note: "" }, 4: { status: "missed", at: AT(15), note: "Gate locked." } }, last: 4 });
  await page.goto("/dashboard");
  await page.getByRole("navigation", { name: "Sections" }).getByRole("tab", { name: "Routes" }).click();
  await expect(page).toHaveURL(/\/routes$/);
  await expect(page.getByRole("heading", { name: "Routes", level: 1 })).toBeVisible();
  await page.screenshot(review("95-routes-list"));
  await page.getByRole("button", { name: /^Brooklyn/ }).click();
  await expect(page.getByText("4 of 14")).toBeVisible();
  // The stop after the last one marked, with no tab bar.
  await expect(stopTitle(page)).toHaveText(/122 Wythe Ave/);
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
  expect(db.runs).toHaveLength(1);
  expect(db.runs[0]).toMatchObject({ name: "Brooklyn", run_date: "2026-12-08", source: "legacy", source_key: "brooklyn-2026-12-08" });
  await expect.poll(() => db.marks.length).toBe(4);
  expect(db.marks.find(mark => mark.package_id === 4)).toMatchObject({ status: "missed", note: "Gate locked.", marked_at: AT(15) });
  await page.waitForTimeout(400);
  await page.screenshot(review("95a-deliveries-run"));
  // X goes back to Routes.
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(/\/routes$/);
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeVisible();
  // Opening again (the old Deliveries address too) doesn't bring the old run or its marks in twice.
  await page.goto("/routes?run=open");
  await expect(page.getByText("4 of 14")).toBeVisible();
  await page.waitForTimeout(500);
  expect(db.runs).toHaveLength(1);
  expect(db.writes.filter(write => write.table === "fl2_delivery_marks")).toHaveLength(4);
  // Another phone with the old page's marks doesn't undo a newer mark saved since.
  const four = db.marks.find(mark => mark.package_id === 4);
  Object.assign(four ?? {}, { status: "delivered", note: null, marked_at: AT(25) });
  await page.evaluate(() => { localStorage.removeItem("fl2-legacy-marks:brooklyn-2026-12-08"); localStorage.removeItem("fl2-legacy-runs-checked"); });
  await page.reload();
  await expect(page.getByText("4 of 14")).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("fl2-legacy-marks:brooklyn-2026-12-08"))).toBeTruthy();
  await page.waitForTimeout(500);
  expect(db.marks.find(mark => mark.package_id === 4)).toMatchObject({ status: "delivered", marked_at: AT(25) });
  expect(db.writes.filter(write => write.table === "fl2_delivery_marks")).toHaveLength(4);
});

test("marking every package moves to the next stop; Not delivered keeps a reason; a call is one tap", async ({ page }) => {
  const db = freshDb();
  await owner(page, db);
  await page.goto("/routes?run=open");
  await expect(page.getByText("0 of 14")).toBeVisible();
  await expect(stopTitle(page)).toHaveText(/245 Wilson St/);
  // The rest of the row calls the person.
  await expect(page.getByRole("link", { name: /^Call / }).first()).toHaveAttribute("href", /^tel:\+1718555/);
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect(page.getByRole("status")).toContainText("Delivered");
  await expect(stopTitle(page)).toHaveText(/716 Bedford Ave/);
  await expect.poll(() => db.marks.map(mark => [mark.package_id, mark.status])).toEqual([[1, "delivered"]]);
  // Undo puts it back.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("0 of 14")).toBeVisible();
  await expect.poll(() => db.marks.length).toBe(0);
  await expect(stopTitle(page)).toHaveText(/245 Wilson St/);
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect(stopTitle(page)).toHaveText(/716 Bedford Ave/);
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  // A stop with two packages: one delivered, one not.
  await expect(stopTitle(page)).toHaveText(/417 Wythe Ave/);
  await page.waitForTimeout(300);
  await page.screenshot(review("95b-deliveries-two-here"));
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect(stopTitle(page)).toHaveText(/417 Wythe Ave/);
  await page.getByRole("button", { name: /^Not delivered / }).nth(1).click();
  await expect(page.getByRole("dialog", { name: "Not delivered" })).toBeVisible();
  await page.getByRole("button", { name: "Building locked" }).click();
  await page.getByRole("textbox", { name: "Note" }).fill("Back door chained.");
  await page.screenshot(review("95c-deliveries-not-delivered"));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(stopTitle(page)).toHaveText(/122 Wythe Ave/);
  await expect.poll(() => db.marks.find(mark => mark.package_id === 4)).toMatchObject({ status: "missed", reason: "Building locked", note: "Back door chained.", retry: true });
  await expect(page.getByText("4 of 14")).toBeVisible();
});

test("with no signal, marks wait on the phone and go when it's back", async ({ page }) => {
  const db = freshDb();
  await owner(page, db);
  await page.goto("/routes?run=open");
  await expect(stopTitle(page)).toHaveText(/245 Wilson St/);
  await page.waitForTimeout(500);
  db.offline = true;
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect(stopTitle(page)).toHaveText(/716 Bedford Ave/);
  await expect(page.getByText("1 of 14")).toBeVisible();
  expect(db.marks).toHaveLength(0);
  // Reopened with no signal, the run and its mark are still there.
  await page.reload();
  await expect(page.getByText("1 of 14")).toBeVisible();
  db.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => db.marks.map(mark => mark.package_id)).toEqual([1]);
});

test("a stop picked from the list comes next; End run shows the report, Restart clears, Finish closes the run", async ({ page }) => {
  const db = freshDb();
  await owner(page, db);
  await page.goto("/routes?run=open");
  await expect(page.getByText("0 of 14")).toBeVisible();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Stops" }).click();
  await page.getByRole("button", { name: /^Show/ }).click();
  await page.getByRole("menuitemradio", { name: "All stops" }).click();
  await page.waitForTimeout(300);
  await page.screenshot(review("95d-deliveries-stops"));
  await page.getByRole("button", { name: /606 Keap St/ }).click();
  await expect(stopTitle(page)).toHaveText(/606 Keap St/);
  // The stop picked leads, and the rest is re-ordered after it.
  await expect.poll(() => (db.runs[0]?.plan as { stops: { label: string }[] }).stops[0]?.label, { timeout: 15000 }).toBe("606 Keap St");
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 15000 });
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect(stopTitle(page)).not.toHaveText(/606 Keap St/);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "End run" }).click();
  await expect(page.getByRole("heading", { name: /Brooklyn/, level: 1 })).toBeVisible();
  await expect(page.getByText(/^Not marked · /)).toBeVisible();
  // Each person: name, address under it, a call on the right.
  await expect(page.getByRole("link", { name: /^Call / }).first()).toHaveAttribute("href", /^tel:/);
  await page.waitForTimeout(300);
  await page.screenshot(review("95e-deliveries-report"));
  await page.getByRole("button", { name: "Restart" }).click();
  await page.getByRole("button", { name: "Clear 1 marks" }).click();
  await expect(page.getByText("0 of 14")).toBeVisible();
  await expect.poll(() => db.marks.length).toBe(0);
  expect(db.writes.some(write => write.table === "fl2_delivery_marks" && write.method === "DELETE" && !write.url.includes("package_id"))).toBe(true);
  // Back to stop 1, in the order the run now has.
  await expect(stopTitle(page)).toHaveText(/606 Keap St/);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "End run" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Routes", level: 1 })).toBeVisible();
  await expect.poll(() => db.runs[0]?.finished_at).toBeTruthy();
  await expect(page.getByRole("button", { name: /Brooklyn/ })).toBeVisible();
});

test("a half done stop comes back after a reopen; a done stop picked from the list opens to change it; photos show in the report", async ({ page }) => {
  const db = freshDb();
  await owner(page, db);
  await page.goto("/routes?run=open");
  await expect(page.getByText("0 of 14")).toBeVisible();
  const pickStop = async (name: RegExp) => {
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Stops" }).click();
    await page.getByRole("button", { name: /^Show/ }).click();
    await page.getByRole("menuitemradio", { name: "All stops" }).click();
    await page.getByRole("button", { name }).click();
  };
  await pickStop(/417 Wythe Ave/);
  await expect(stopTitle(page)).toHaveText(/417 Wythe Ave/);
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect.poll(() => db.marks.length).toBe(1);
  await page.reload();
  await expect(page.getByText("1 of 14")).toBeVisible();
  await expect(stopTitle(page)).toHaveText(/417 Wythe Ave/);
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect(stopTitle(page)).not.toHaveText(/417 Wythe Ave/);
  // The done stop opens again, with its marks to change and a way on.
  await pickStop(/417 Wythe Ave/);
  await expect(stopTitle(page)).toHaveText(/417 Wythe Ave/);
  await page.getByRole("button", { name: "Next stop" }).click();
  await expect(stopTitle(page)).not.toHaveText(/417 Wythe Ave/);
  // A not delivered package with a photo shows it in the report.
  db.marks.push({ run_id: db.runs[0]?.id, package_id: 1, status: "missed", reason: "No answer", note: null, retry: false, marked_at: AT(20), photo: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCOiiivmj7A/9k=" });
  await page.reload();
  await expect(page.getByText("3 of 14")).toBeVisible();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "End run" }).click();
  await expect(page.getByRole("button", { name: /^Photo for / })).toBeVisible();
});

test("the run waits for its saved marks before anything can be marked", async ({ page }) => {
  const db = freshDb();
  await owner(page, db, { done: [1], outcomes: { 1: { status: "delivered", at: AT(5), note: "" } }, last: 1 });
  await page.goto("/routes?run=open");
  await expect(page.getByText("1 of 14")).toBeVisible();
  // A phone with nothing saved, while the marks can't be read: no stop to mark over them.
  db.marksDown = true;
  // The phone's saved copy is dropped before the app starts, so the marks have to come from the database.
  await page.addInitScript(() => {
    if (sessionStorage.getItem("drop-saved-copy")) for (const key of Object.keys(localStorage)) if (key.startsWith("fl2-query")) localStorage.removeItem(key);
  });
  await page.evaluate(() => sessionStorage.setItem("drop-saved-copy", "1"));
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText("No signal. The run opens when it's back.", { timeout: 15000 });
  await expect(page.getByRole("button", { name: /^Delivered / })).toHaveCount(0);
  db.marksDown = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("1 of 14")).toBeVisible();
});

test("a new run from a CSV: addresses found, one not, the route made; picking a stop out of order re-orders the rest", async ({ page }) => {
  const db: DeliveryDb = { ...freshDb(), oldRuns: [] };
  await owner(page, db);
  // The street data: three addresses on the map, one not; no street times or lines (the grid estimate is used).
  const places: Record<string, [number, number]> = { "12 Lee Ave": [-73.9602, 40.7051], "40 Lee Ave": [-73.9590, 40.7043], "5 Ross St": [-73.9612, 40.7066], "99 Hooper St": [-73.9570, 40.7071], "1 Kent Ave": [-73.9650, 40.7100] };
  await page.route("**/api/deliveries", async route => {
    const body = route.request().postDataJSON() as { kind: string; addresses?: string[] };
    if (body.kind !== "addresses") return route.fulfill({ status: 502, json: { error: "no streets" } });
    const found = (body.addresses ?? []).map(text => {
      const key = Object.keys(places).find(street => text.startsWith(street));
      return key ? { at: places[key], label: key, place: "Brooklyn" } : null;
    });
    return route.fulfill({ json: { found } });
  });
  await page.goto("/routes");
  await expect(page.getByRole("heading", { name: "Routes", level: 1 })).toBeVisible();
  await page.getByLabel("New run from a CSV").setInputFiles({ name: "Tuesday.csv", mimeType: "text/csv", buffer: Buffer.from(
    "Name,Address,Apt,Phone\nMoshe Katz,12 Lee Ave,1,718-555-0101\nChana Weiss,12 Lee Ave,2,\nYossi Lowy,5 Ross St,,\nDovid Green,1 Nowhere Pl,,\n",
  ) });
  const sheet = page.getByRole("dialog", { name: "New run" });
  await expect(sheet.getByText("Not found")).toBeVisible();
  await expect(sheet.getByText("3 of 4")).toBeVisible();
  // The address not found is fixed and found.
  const missing = sheet.getByRole("textbox", { name: "Address for Dovid Green" });
  await missing.fill("99 Hooper St");
  await missing.press("Enter");
  await expect(sheet.getByText("Not found")).toHaveCount(0);
  await expect(sheet.getByText("4 of 4")).toBeVisible();
  await sheet.getByRole("textbox", { name: "End", exact: true }).fill("1 Kent Ave");
  await page.waitForTimeout(300);
  await page.screenshot(review("95f-deliveries-new-run"));
  await sheet.getByRole("button", { name: "Make" }).click();
  await expect(page.getByText("0 of 4")).toBeVisible({ timeout: 15000 });
  expect(db.runs).toHaveLength(1);
  expect(db.runs[0]).toMatchObject({ name: "Tuesday", source: "csv", plan: { end: { label: "1 Kent Ave" } } });
  const plan = db.runs[0]?.plan as { stops: { label: string; packages: { name: string; unit?: string }[] }[] };
  expect(plan.stops).toHaveLength(3);
  expect(plan.stops.find(stop => stop.label === "12 Lee Ave")?.packages).toMatchObject([{ name: "Moshe Katz", unit: "1" }, { name: "Chana Weiss", unit: "2" }]);
  // A stop picked out of order comes next and the rest is re-ordered after it.
  const last = plan.stops[2]?.label ?? "";
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Stops" }).click();
  await page.getByRole("button", { name: new RegExp(last) }).click();
  await expect(stopTitle(page)).toHaveText(new RegExp(last));
  await expect.poll(() => (db.runs[0]?.plan as typeof plan).stops[0]?.label, { timeout: 15000 }).toBe(last);
  await expect(stopTitle(page)).toHaveText(new RegExp(last));
  await expect(page.getByText("1 of 3")).toBeVisible();
});

test("a search in Stops finds each person, not the stop, and opens their stop with their row lit", async ({ page }) => {
  const db = freshDb();
  await owner(page, db);
  await page.goto("/routes?run=open");
  await expect(page.getByText("0 of 14")).toBeVisible();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Stops" }).click();
  await page.getByRole("searchbox", { name: "Find a person" }).fill("roth");
  const result = page.getByRole("button", { name: /Leah Roth/ });
  await expect(result).toContainText("431 Wythe Ave · Unit 1A");
  await page.waitForTimeout(300);
  await page.screenshot(review("95g-deliveries-search"));
  await result.click();
  await expect(stopTitle(page)).toHaveText(/417 Wythe Ave/);
  await expect(page.locator("[data-found]")).toContainText("Leah Roth");
  // Looking someone up doesn't re-order the run.
  expect(db.writes.some(write => write.table === "fl2_delivery_runs" && write.method === "PATCH")).toBe(false);
  // One button goes back to the next stop and the driver.
  await page.screenshot(review("95h-deliveries-locate"));
  await page.getByRole("button", { name: "Center on me" }).click();
  await expect(stopTitle(page)).toHaveText(/245 Wilson St/);
});

test("a run's link shows what's coming up while it's under way, and the report once it's finished", async ({ page }) => {
  const db = freshDb();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: (text: string) => { (window as unknown as { copied: string }).copied = text; return Promise.resolve(); } } });
  });
  await owner(page, db);
  await page.goto("/routes?run=open");
  await expect(page.getByText("0 of 14")).toBeVisible();
  await page.getByRole("button", { name: /^Delivered / }).first().click();
  await expect.poll(() => db.marks.length).toBe(1);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Share link" }).click();
  await expect(page.getByRole("status")).toHaveText("Link copied");
  const url = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(url).toMatch(/\/run\/[a-f0-9]{32}$/);
  expect(db.links).toHaveLength(1);
  // Sharing again gives the same link.
  await page.goto(new URL(url).pathname);
  await expect(page.getByRole("heading", { name: /Brooklyn/, level: 1 })).toBeVisible();
  await expect(page.getByText("1 of 14 delivered")).toBeVisible();
  await expect(page.getByText(/^Coming up · /)).toBeVisible();
  await expect(page.getByText("Next", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Call / })).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.screenshot(review("95i-deliveries-link-live"));
  // Finished: the report.
  const run = db.runs[0];
  if (run) run.finished_at = AT(40);
  await page.reload();
  await expect(page.getByText(/^Not marked · /)).toBeVisible();
  await expect(page.getByText(/^Coming up/)).toHaveCount(0);
  // A link that isn't there.
  await page.goto("/run/0123456789abcdef0123456789abcdef");
  await expect(page.getByRole("heading", { name: "This link is off" })).toBeVisible();
  // Settings > Report links lists it beside report links, and turns it off.
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sharing" }).click();
  await page.getByRole("button", { name: /^Report links/ }).click();
  await page.getByRole("button", { name: /Brooklyn · Dec 8/ }).click();
  await page.getByRole("button", { name: "Turn off link" }).click();
  await expect.poll(() => db.links?.length).toBe(0);
  await page.goto(new URL(url).pathname);
  await expect(page.getByRole("heading", { name: "This link is off" })).toBeVisible();
});

test("another driver cannot open the Routes tab or its direct URL", async ({ page }) => {
  await mockDatabase(page, new Map(), emptyLedger());
  await signInAs(page, DRIVER_ID, "other.driver@example.com");
  await page.goto("/deliveries");
  await expect(page).toHaveURL(/\/$/);
  const nav = page.getByRole("navigation", { name: "Sections" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("tab", { name: "Routes" })).toHaveCount(0);
});

test("a signed-out visitor cannot open the direct Deliveries URL", async ({ mocked: page }) => {
  await page.goto("/deliveries");
  await expect(page).toHaveURL(/\/$/);
});
