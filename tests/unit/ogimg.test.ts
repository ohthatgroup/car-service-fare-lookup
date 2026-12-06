import { expect, test } from "vitest";
import { amountSize, lineSize, previewFor, previewOfFare, renderCard, renderPreview } from "../../api/ogimg";

/** A tiny synthetic gray JPEG, standing in for a vehicle photo. */
const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAADAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzmiiigD//2Q==";
const size = (png: Uint8Array) => [Buffer.from(png).readUInt32BE(16), Buffer.from(png).readUInt32BE(20)];

test("every version of the link preview is a 1200 × 630 PNG", async () => {
  const base = { route: "Borough Park → JFK", amount: "$110", extras: "", photo: null };
  for (const preview of [null, base, { ...base, extras: "Round trip · Mini van" }, { ...base, photo: PHOTO }, { ...base, extras: "Round trip", photo: PHOTO }]) {
    const png = await renderCard(preview);
    expect(Buffer.from(png).subarray(1, 4).toString()).toBe("PNG");
    expect(size(png)).toEqual([1200, 630]);
  }
  expect(size(await renderPreview(new URLSearchParams({ a: "$145", r: "Borough Park → JFK", x: "Round trip · Mini van" })))).toEqual([1200, 630]);
}, 30_000);

test("a shared fare shows its vehicle photo and its extras: round trip and what was added, by today's names, not the base price", () => {
  const fare = { from: "Borough Park", to: "JFK", round: true, amount: "$200",
    lines: [{ label: "Base fare", amount: 165 }, { label: "Mini van", amount: 15 }, { label: "Waiting", amount: 20 }], vehicle: { name: "SUV", photo: PHOTO } };
  expect(previewOfFare(fare)).toEqual({ route: "Borough Park → JFK", amount: "$200", extras: "Round trip · Minivan / SUV (8 passenger) · Waiting", photo: PHOTO });
  expect(previewOfFare({ from: "Borough Park", to: "JFK", amount: "$110" })).toEqual({ route: "Borough Park → JFK", amount: "$110", extras: "", photo: null });
  // Anything but a JPEG data URL is left out, and a fare without an amount isn't one.
  expect(previewOfFare({ amount: "$110", vehicle: { photo: "https://example.com/car.jpg" } })?.photo).toBeNull();
  expect(previewOfFare({ from: "A", to: "B" })).toBeNull();
});

test("a long route and long add-on names are kept whole, to wrap on the card", () => {
  const from = "Congregation Yetev Lev D'Satmar, 152 Rodney Street, Williamsburg";
  const to = "Newark Liberty International Airport (EWR) Terminal C Departures";
  const added = "Car seat for the baby and a booster for the older one";
  const preview = previewOfFare({ from, to, amount: "$245", lines: [{ label: "Base fare", amount: 225 }, { label: added, amount: 20 }] });
  expect(preview?.route).toBe(from + " → " + to);
  expect(preview?.extras).toBe(added);
});

test("without a shared fare, the query's route and amount show, and no amount is the app's own card", async () => {
  expect(await previewFor(new URLSearchParams({ a: "$85", r: "Borough Park → JFK" }))).toEqual({ route: "Borough Park → JFK", amount: "$85", extras: "", photo: null });
  expect(await previewFor(new URLSearchParams({ a: "Fare Lookup" }))).toBeNull();
  expect(await previewFor(new URLSearchParams())).toBeNull();
});

test("long prices and routes get smaller so they fit on one line", () => {
  expect(amountSize("$85", 500, 230)).toBe(230);
  expect(amountSize("$1,050", 500, 230)).toBeLessThan(230);
  expect(amountSize("$1,050.00", 500, 230)).toBeLessThan(amountSize("$1,050", 500, 230));
  expect(lineSize("JFK → Monsey", 520, 40)).toBe(40);
  expect(lineSize("Williamsburg → Borough Park", 520, 40)).toBeLessThan(40);
  expect(lineSize("Kiryas Joel → LaGuardia Terminal B, Departures level", 520, 40)).toBe(28);
});
